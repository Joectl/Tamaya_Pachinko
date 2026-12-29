// Tamaya — a self-contained Windows host. All playable resources come directly
// from this binary. No local listener or temporary
// web server is required and no remote document can become the top-level page.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <windowsx.h>
#include <wincred.h>
#include <wincrypt.h>
#include <dpapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <shellapi.h>
#include <dwmapi.h>
#include <wrl.h>
#include <wrl/event.h>
#include <WebView2.h>
#include <string>
#include <string_view>
#include <vector>
#include <cstdint>
#include <cwchar>
#include <cmath>
#include <algorithm>

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;
using std::wstring;
using std::wstring_view;

struct Asset {const wchar_t* name;const wchar_t* mime;int id;};
#include "assets.h"

namespace {
constexpr wchar_t kOrigin[]=L"https://tamaya.invalid";
constexpr wchar_t kClass[]=L"TamayaPachinkoWindow";
constexpr wchar_t kTitle[]=L"Tamaya  \u00b7  Pachinko";
constexpr UINT_PTR SAVE_TIMEOUT=1, START_TIMEOUT=2, CHECK_DELAY=3, CHECK_TIMEOUT=4;
constexpr UINT TOGGLE_FULL=WM_APP+1, CHECK_DONE=WM_APP+2, CLOSE_NOW=WM_APP+3;
HINSTANCE instance=nullptr;
HWND window=nullptr;
ComPtr<ICoreWebView2Environment> environment;
ComPtr<ICoreWebView2Controller> controller;
ComPtr<ICoreWebView2> view;
bool fullscreen=false,ready=false,saving=false,smoke=false,exiting=false;
int resultCode=0;
WINDOWPLACEMENT placement{sizeof(WINDOWPLACEMENT)};
wstring home=kOrigin;
wstring dataDir,setupFile;
wstring credentialName=L"Tamaya Pachinko / linked PC / ";
HBRUSH background=nullptr;

wstring fromCom(LPWSTR p){
  wstring s=p?p:L"";
  CoTaskMemFree(p);
  return s;
}
void end(int code){
  resultCode=code;
  PostMessageW(window,CLOSE_NOW,0,0);
}
void error(const wchar_t* what,HRESULT hr=E_FAIL,int code=1){
  if(exiting)return;
  if(!smoke){
    wchar_t body[880]{};
    swprintf_s(body,L"%s\n\nWindows error 0x%08X",what,(unsigned)hr);
    MessageBoxW(window,body,kTitle,MB_ICONERROR|MB_OK);
  }
  end(code);
}
void resize(){
  if(!controller||!window)return;
  RECT r{};GetClientRect(window,&r);
  if(r.right>0&&r.bottom>0){
    // On displays with a large Windows scale, ensure the HUD retains room
    // for the dial and button labels even when the window is not maximized.
    ComPtr<ICoreWebView2Controller3> scaled;
    if(SUCCEEDED(controller.As(&scaled))){
      const double dpi=GetDpiForWindow(window)/96.0;
      const double ratio=std::max(1.0,std::min({dpi,r.right/1270.0,r.bottom/716.0}));
      double current=0;
      scaled->get_RasterizationScale(&current);
      if(std::abs(current-ratio)>.012)scaled->put_RasterizationScale(ratio);
    }
    controller->put_Bounds(r);
  }
}
void toggleFull(){
  if(smoke||!window)return;
  if(!fullscreen){
    GetWindowPlacement(window,&placement);
    MONITORINFO mi{sizeof(mi)};
    GetMonitorInfoW(MonitorFromWindow(window,MONITOR_DEFAULTTONEAREST),&mi);
    SetWindowLongPtrW(window,GWL_STYLE,WS_POPUP|WS_CLIPCHILDREN|WS_VISIBLE);
    const RECT& r=mi.rcMonitor;
    SetWindowPos(window,HWND_TOP,r.left,r.top,r.right-r.left,r.bottom-r.top,SWP_FRAMECHANGED);
    fullscreen=true;
  }else{
    SetWindowLongPtrW(window,GWL_STYLE,WS_OVERLAPPEDWINDOW|WS_CLIPCHILDREN|WS_VISIBLE);
    SetWindowPlacement(window,&placement);
    SetWindowPos(window,nullptr,0,0,0,0,SWP_NOZORDER|SWP_NOMOVE|SWP_NOSIZE|SWP_FRAMECHANGED);
    fullscreen=false;
  }
  if(view)view->PostWebMessageAsString(fullscreen?L"full":L"normal");
  resize();
}
HRESULT resource(ICoreWebView2*,ICoreWebView2WebResourceRequestedEventArgs* args){
  ComPtr<ICoreWebView2WebResourceRequest> req;
  if(FAILED(args->get_Request(&req))||!req)return S_OK;
  LPWSTR raw=nullptr;
  if(FAILED(req->get_Uri(&raw)))return S_OK;
  wstring url=fromCom(raw);
  if(url.rfind(kOrigin,0)!=0)return S_OK;
  auto key=url.substr(std::size(kOrigin)-1);
  const size_t q=key.find_first_of(L"?#");
  if(q!=wstring::npos)key.resize(q);
  if(key==L"/")key=L"/index.html";
  ComPtr<IStream> bytes;
  wstring headers=L"Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n";
  for(const Asset& a:kAssets){
    if(key!=a.name)continue;
    const auto h=FindResourceW(instance,MAKEINTRESOURCEW(a.id),RT_RCDATA);
    if(!h)break;
    const DWORD n=SizeofResource(instance,h);
    const auto data=LockResource(LoadResource(instance,h));
    if(!data||!n)break;
    bytes.Attach(SHCreateMemStream(static_cast<const BYTE*>(data),n));
    headers.append(L"Content-Type: ").append(a.mime).append(L"\r\nContent-Length: ").append(std::to_wstring(n)).append(L"\r\n");
    break;
  }
  ComPtr<ICoreWebView2WebResourceResponse> resp;
  HRESULT hr=environment->CreateWebResourceResponse(bytes.Get(),bytes?200:404,bytes?L"OK":L"Not Found",headers.c_str(),&resp);
  if(SUCCEEDED(hr))args->put_Response(resp.Get());
  return hr;
}

// An isolated smoke profile checks the signed-out screen without credentials.
void verifyControls(){
  const auto cb=Callback<ICoreWebView2ExecuteScriptCompletedHandler>([](HRESULT hr,LPCWSTR value)->HRESULT{
    end(SUCCEEDED(hr)&&value&&wcscmp(value,L"true")==0?0:29);
    return S_OK;
  });
  constexpr wchar_t check[]=LR"js((()=>{
    const $=id=>document.getElementById(id);
    return !$('entry').hidden && $('game').hidden && $('game').inert &&
      !!$('userName') && $('passWord')?.type==='password' && !!$('authenticate') && !$('machines').children.length;
  })())js";
  if(FAILED(view->ExecuteScript(check,cb.Get())))end(28);
}

bool validGrant(wstring_view text){
  return text.size()==64&&text.find_first_not_of(L"0123456789abcdef")==wstring_view::npos;
}
void readGrant(){
  wstring reply=L"link:";
  PCREDENTIALW item=nullptr;
  if(!smoke&&CredReadW(credentialName.c_str(),CRED_TYPE_GENERIC,0,&item)){
    if(item->CredentialBlobSize==64*sizeof(wchar_t)){
      wstring data(64,L'\0');
      memcpy(data.data(),item->CredentialBlob,item->CredentialBlobSize);
      if(validGrant(data))reply+=data;
      SecureZeroMemory(data.data(),data.size()*sizeof(wchar_t));
    }
    CredFree(item);
  }
  view->PostWebMessageAsString(reply.c_str());
  SecureZeroMemory(reply.data(),reply.size()*sizeof(wchar_t));
}
// Only the Windows user who installed the enrollment proof can unlock it.
// It is unrelated to the account password and is ignored after registration.
void readSetup(){
  wstring reply=L"setup:";
  reply.reserve(72);
  HANDLE file=CreateFileW(setupFile.c_str(),GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr);
  if(file!=INVALID_HANDLE_VALUE){
    BYTE sealed[4096]{};
    DWORD used=0;
    if(ReadFile(file,sealed,sizeof(sealed),&used,nullptr)&&used&&used<sizeof(sealed)){
      DATA_BLOB in{used,sealed},out{};
      if(CryptUnprotectData(&in,nullptr,nullptr,nullptr,nullptr,CRYPTPROTECT_UI_FORBIDDEN,&out)){
        static constexpr wchar_t hex[]=L"0123456789abcdef";
        if(out.cbData==32)for(DWORD i=0;i<out.cbData;i++){
          reply+=hex[out.pbData[i]>>4];reply+=hex[out.pbData[i]&15];
        }
        SecureZeroMemory(out.pbData,out.cbData);LocalFree(out.pbData);
      }
    }
    CloseHandle(file);
  }
  view->PostWebMessageAsString(reply.c_str());
  SecureZeroMemory(reply.data(),reply.size()*sizeof(wchar_t));
}
void saveGrant(wstring token){
  if(smoke||!validGrant(token))return;
  CREDENTIALW c{};
  c.Type=CRED_TYPE_GENERIC;
  c.TargetName=credentialName.data();
  c.Persist=CRED_PERSIST_LOCAL_MACHINE;
  c.CredentialBlobSize=DWORD(token.size()*sizeof(wchar_t));
  c.CredentialBlob=reinterpret_cast<LPBYTE>(token.data());
  CredWriteW(&c,0);
  SecureZeroMemory(token.data(),token.size()*sizeof(wchar_t));
}
void capture(){
  ComPtr<IStream> stream;
  if(FAILED(CreateStreamOnHGlobal(nullptr,TRUE,&stream))){end(23);return;}
  const auto cb=Callback<ICoreWebView2CapturePreviewCompletedHandler>([stream](HRESULT hr)->HRESULT{
    if(FAILED(hr)){end(24);return S_OK;}
    STATSTG st{};stream->Stat(&st,STATFLAG_NONAME);
    if(st.cbSize.QuadPart<40000||st.cbSize.QuadPart>30000000){end(25);return S_OK;}
    LARGE_INTEGER start{};
    stream->Seek(start,STREAM_SEEK_SET,nullptr);
    HANDLE out=GetStdHandle(STD_OUTPUT_HANDLE);
    if(out&&out!=INVALID_HANDLE_VALUE&&GetFileType(out)==FILE_TYPE_PIPE){
      BYTE buffer[16384];ULONG n=0;DWORD wrote=0;
      while(SUCCEEDED(stream->Read(buffer,sizeof(buffer),&n))&&n>0){
        if(!WriteFile(out,buffer,n,&wrote,nullptr)||wrote!=n){end(26);return S_OK;}
      }
    }
    PostMessageW(window,CHECK_DONE,0,0);return S_OK;
  });
  if(FAILED(view->CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,stream.Get(),cb.Get())))end(27);
}
HRESULT message(ICoreWebView2*,ICoreWebView2WebMessageReceivedEventArgs* args){
  LPWSTR raw=nullptr;
  if(FAILED(args->get_Source(&raw))||fromCom(raw)!=home)return S_OK;
  raw=nullptr;
  if(FAILED(args->TryGetWebMessageAsString(&raw)))return S_OK;
  const auto value=fromCom(raw);
  if(value==L"read-link"){readGrant();return S_OK;}
  if(!smoke){
    if(value==L"read-setup"){readSetup();return S_OK;}
    if(value==L"verify-key"){
      ShellExecuteW(window,L"open",L"https://tamaya-pachinko-jackpots.pithypassionflower8.chatgpt.site/verify",nullptr,nullptr,SW_SHOWNORMAL);
      return S_OK;
    }
    if(value==L"forget-link"){CredDeleteW(credentialName.c_str(),CRED_TYPE_GENERIC,0);return S_OK;}
    if(value.starts_with(L"remember:")){saveGrant(value.substr(9));return S_OK;}
  }
  if(value==L"ready"){
    ready=true;KillTimer(window,START_TIMEOUT);
    if(smoke)SetTimer(window,CHECK_DELAY,1250,nullptr);
    else if(controller)controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
  }else if(value==L"fullscreen")PostMessageW(window,TOGGLE_FULL,0,0);
  else if(value==L"saved"&&saving)end(0);
  else if(value==L"boot-error")error(L"An embedded game asset could not be loaded. Try the original executable.",E_FAIL,21);
  return S_OK;
}

HRESULT controllerReady(HRESULT hr,ICoreWebView2Controller* host){
  if(!window||exiting)return S_OK;
  if(FAILED(hr)||!host){error(L"Could not start the game window.",hr,7);return S_OK;}
  controller=host;
  ComPtr<ICoreWebView2Controller3> scaled;
  if(SUCCEEDED(controller.As(&scaled)))scaled->put_ShouldDetectMonitorScaleChanges(FALSE);
  if(FAILED(controller->get_CoreWebView2(&view))||!view){error(L"Could not access the game surface.",hr,8);return S_OK;}
  ComPtr<ICoreWebView2Controller2> controller2;
  if(SUCCEEDED(controller.As(&controller2)))controller2->put_DefaultBackgroundColor({255,9,7,10});
  ComPtr<ICoreWebView2Settings> settings;
  if(SUCCEEDED(view->get_Settings(&settings))){
    settings->put_IsStatusBarEnabled(FALSE);
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_AreDefaultContextMenusEnabled(FALSE);
    settings->put_IsZoomControlEnabled(FALSE);
    settings->put_IsWebMessageEnabled(TRUE);
    ComPtr<ICoreWebView2Settings3> s3;
    if(SUCCEEDED(settings.As(&s3)))s3->put_AreBrowserAcceleratorKeysEnabled(FALSE);
    ComPtr<ICoreWebView2Settings4> s4;
    if(SUCCEEDED(settings.As(&s4))){
      s4->put_IsPasswordAutosaveEnabled(FALSE);
      s4->put_IsGeneralAutofillEnabled(FALSE);
    }
  }
  EventRegistrationToken token{};
  view->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(resource).Get(),&token);
  view->AddWebResourceRequestedFilter(L"https://tamaya.invalid/*",COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
  view->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>(message).Get(),&token);
  view->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>(
    [](ICoreWebView2*,ICoreWebView2NavigationStartingEventArgs* a)->HRESULT{
      LPWSTR u=nullptr;a->get_Uri(&u);
      const auto uri=fromCom(u);
      if(uri!=home)a->put_Cancel(TRUE);
      return S_OK;
    }).Get(),&token);
  view->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
    [](ICoreWebView2*,ICoreWebView2NewWindowRequestedEventArgs* a)->HRESULT{
      a->put_Handled(TRUE);return S_OK;
    }).Get(),&token);
  view->add_PermissionRequested(Callback<ICoreWebView2PermissionRequestedEventHandler>(
    [](ICoreWebView2*,ICoreWebView2PermissionRequestedEventArgs* a)->HRESULT{
      a->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);return S_OK;
    }).Get(),&token);
  controller->add_AcceleratorKeyPressed(Callback<ICoreWebView2AcceleratorKeyPressedEventHandler>(
    [](ICoreWebView2Controller*,ICoreWebView2AcceleratorKeyPressedEventArgs* a)->HRESULT{
      UINT key=0;COREWEBVIEW2_KEY_EVENT_KIND kind{};
      a->get_VirtualKey(&key);a->get_KeyEventKind(&kind);
      if((kind==COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN||kind==COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN)&&
          (key==VK_F11||key==VK_F3||(key==VK_RETURN&&(GetKeyState(VK_MENU)&0x8000)))){
        a->put_Handled(TRUE);
        COREWEBVIEW2_PHYSICAL_KEY_STATUS status{};a->get_PhysicalKeyStatus(&status);
        if(!status.WasKeyDown){
          if(key==VK_F3)PostMessageW(window,WM_APP+8,0,0);
          else PostMessageW(window,TOGGLE_FULL,0,0);
        }
      }
      return S_OK;
    }).Get(),&token);
  resize();controller->put_IsVisible(TRUE);
  hr=view->Navigate(home.c_str());
  if(FAILED(hr))error(L"Could not open the game.",hr,9);
  return S_OK;
}
HRESULT environmentReady(HRESULT hr,ICoreWebView2Environment* env){
  if(exiting||!window)return S_OK;
  if(FAILED(hr)||!env){
    error(L"Tamaya needs Microsoft Edge WebView2 Runtime (x64). Install the Evergreen Runtime from Microsoft and start the game again.",hr,4);return S_OK;
  }
  environment=env;
  hr=env->CreateCoreWebView2Controller(window,Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(controllerReady).Get());
  if(FAILED(hr))error(L"WebView2 could not create the display.",hr,5);
  return S_OK;
}
LRESULT CALLBACK windowProc(HWND h,UINT msg,WPARAM w,LPARAM l){
  switch(msg){
    case WM_SIZE:
      if(controller){controller->put_IsVisible(w!=SIZE_MINIMIZED);resize();}
      return 0;
    case WM_GETMINMAXINFO:{
      if(fullscreen||smoke)break;
      const UINT dpi=GetDpiForWindow(h);
      auto* info=reinterpret_cast<MINMAXINFO*>(l);
      info->ptMinTrackSize.x=std::min(MulDiv(960,dpi,96),GetSystemMetrics(SM_CXSCREEN));
      info->ptMinTrackSize.y=std::min(MulDiv(588,dpi,96),GetSystemMetrics(SM_CYSCREEN));
      return 0;
    }
    case WM_DPICHANGED:{
      const auto r=reinterpret_cast<RECT*>(l);
      SetWindowPos(h,nullptr,r->left,r->top,r->right-r->left,r->bottom-r->top,SWP_NOACTIVATE|SWP_NOZORDER);
      resize();return 0;
    }
    case WM_MOVE:if(controller)controller->NotifyParentWindowPositionChanged();return 0;
    case WM_SETFOCUS:if(controller&&!smoke)controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);return 0;
    case TOGGLE_FULL:toggleFull();return 0;
    case CHECK_DONE:if(smoke&&view)verifyControls();return 0;
    case WM_APP+8:if(view)view->PostWebMessageAsString(L"debug");return 0;
    case WM_TIMER:
      KillTimer(h,w);
      if(w==CHECK_DELAY && smoke && view)capture();
      if(w==SAVE_TIMEOUT)end(0);
      if(w==CHECK_TIMEOUT&&smoke)end(30);
      if(w==START_TIMEOUT&&!ready)error(L"The game took too long to load. Check that the Microsoft WebView2 Runtime is installed and working.",E_FAIL,19);
      return 0;
    case WM_CLOSE:
      if(view&&ready&&!saving&&!smoke){
        saving=true;SetTimer(h,SAVE_TIMEOUT,8500,nullptr);
        if(SUCCEEDED(view->PostWebMessageAsString(L"save")))return 0;
      }
      [[fallthrough]];
    case CLOSE_NOW:
      exiting=true;
      if(controller)controller->Close();
      DestroyWindow(h);return 0;
    case WM_DESTROY:window=nullptr;PostQuitMessage(resultCode);return 0;
    case WM_ERASEBKGND:{
      RECT r{};GetClientRect(h,&r);FillRect((HDC)w,&r,background);return 1;
    }
  }
  return DefWindowProcW(h,msg,w,l);
}
void args(){
  int n=0;auto av=CommandLineToArgvW(GetCommandLineW(),&n);
  home+=L"/";
  for(int i=1;av&&i<n;i++)if(wstring_view(av[i])==L"--smoke")smoke=true;
  if(av)LocalFree(av);
}
}

int WINAPI wWinMain(HINSTANCE inst,HINSTANCE,LPWSTR,int){
  instance=inst;args();
  if(FAILED(CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED)))return 2;
  PWSTR folder=nullptr;
  if(FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData,KF_FLAG_CREATE,nullptr,&folder))){CoUninitialize();return 3;}
  dataDir=fromCom(folder)+L"\\Tamaya Pachinko";
  // Each simultaneous window has its own local link to a player.
  int seat=1;
  HANDLE seatLock=nullptr;
  if(!smoke){
    for(;seat<=20;seat++){
      const wstring name=L"Local\\TamayaPachinkoSeat-v1-"+std::to_wstring(seat);
      seatLock=CreateMutexW(nullptr,FALSE,name.c_str());
      if(!seatLock||GetLastError()!=ERROR_ALREADY_EXISTS)break;
      CloseHandle(seatLock);seatLock=nullptr;
    }
  }
  if(smoke){
    wchar_t here[32768]{};GetCurrentDirectoryW(DWORD(std::size(here)),here);
    dataDir=wstring(here)+L"\\smoke-profile";
  }
  CreateDirectoryW(dataDir.c_str(),nullptr);
  setupFile=dataDir+L"\\admin-setup.bin";
  credentialName+=std::to_wstring(seat);
  dataDir+=L"\\Browser";
  if(seat>1)dataDir+=L"-"+std::to_wstring(seat);
  background=CreateSolidBrush(RGB(9,7,10));
  WNDCLASSEXW wc{sizeof(wc)};wc.style=CS_HREDRAW|CS_VREDRAW;
  wc.lpfnWndProc=windowProc;wc.hInstance=instance;
  wc.hIcon=LoadIconW(inst,MAKEINTRESOURCEW(1));wc.hIconSm=wc.hIcon;
  wc.hCursor=LoadCursorW(nullptr,IDC_ARROW);wc.hbrBackground=background;wc.lpszClassName=kClass;
  if(!RegisterClassExW(&wc))return 10;
  RECT area{};SystemParametersInfoW(SPI_GETWORKAREA,0,&area,0);
  const int width=smoke?1440:(area.right-area.left)*91/100;
  const int height=smoke?810:std::min<int>((area.bottom-area.top)*94/100,width*9/16+40);
  window=CreateWindowExW(0,kClass,kTitle,(smoke?WS_POPUP:WS_OVERLAPPEDWINDOW)|WS_CLIPCHILDREN,
      (area.left+area.right-width)/2,(area.top+area.bottom-height)/2,width,height,nullptr,nullptr,inst,nullptr);
  if(!window)return 11;
  BOOL dark=TRUE;DwmSetWindowAttribute(window,20,&dark,sizeof(dark));
  if(!smoke){ShowWindow(window,SW_SHOWMAXIMIZED);UpdateWindow(window);}
  SetTimer(window,START_TIMEOUT,28000,nullptr);
  if(smoke)SetTimer(window,CHECK_TIMEOUT,35000,nullptr);
  HRESULT hr=CreateCoreWebView2EnvironmentWithOptions(nullptr,dataDir.c_str(),nullptr,
      Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(environmentReady).Get());
  if(FAILED(hr))error(L"Microsoft Edge WebView2 Runtime could not start. Install the x64 Evergreen Runtime from Microsoft.",hr,6);
  MSG msg{};
  while(GetMessageW(&msg,nullptr,0,0)>0){TranslateMessage(&msg);DispatchMessageW(&msg);}
  view.Reset();controller.Reset();environment.Reset();
  if(seatLock)CloseHandle(seatLock);
  DeleteObject(background);CoUninitialize();
  return resultCode;
}

