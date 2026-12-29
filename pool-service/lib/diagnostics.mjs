// Only sent to authenticated administrators. No account data is interpolated.
export const diagnostics=`<aside id="diagnostics" aria-label="Debug panel" hidden>
  <div class="dg-header"><span><i data-icon="bug"></i>Debug panel</span><button class="round" id="closeDebug" aria-label="Close debug panel"><i data-icon="close"></i></button></div>
  <div id="dgRushClock" hidden><span>Rush timer</span><b id="dgRushState">Ready</b><output class="mono" id="dgRushTime">0.000 s</output></div>
  <div class="dg-scroll">
    <div class="mono" id="perf"></div>
    <canvas id="graph" width="528" height="70" aria-label="Frame rate history"></canvas>
    <div class="metrics" id="metrics"></div>
    <div id="dgMeters" class="mono"><span>JP <b id="dgJValue">1,000.00</b></span><span>EXJP <b id="dgEValue">5,000.00</b></span><b id="dgCharges">×0</b></div>
    <div class="row"><button id="dgPause">Pause</button><button id="dgStep">Step 1 tick</button></div>
    <div class="row"><button id="wire" aria-pressed="false">Hitboxes</button><button id="paths" aria-pressed="false">Trails</button></div>
    <div id="mutable">
      <div class="groupTitle">Simulation</div>
      <label class="range">Speed<output id="speedText">1.00×</output><input aria-label="Simulation speed" id="speed" type="range" min="0.25" max="3" step="0.25" value="1"></label>
      <label class="range">Gravity<output id="gravityText">1.00×</output><input aria-label="Gravity" id="gravity" type="range" min="0.25" max="2" step="0.05" value="1"></label>
      <label class="range">Bounce<output id="bounceText">1.00×</output><input aria-label="Bounce" id="bounce" type="range" min="0.4" max="1.5" step="0.05" value="1"></label>
      <div class="row"><button id="dgDrop" aria-pressed="false">Click to drop</button><button id="dgGive">+100 balls</button></div>
      <div class="row"><button id="dgBonus">Force bonus</button><button id="dgClear">Clear field</button></div>
      <div id="dgSpins" class="row"><button id="dgExtra">+1 spin</button><button id="dgFill">Fill reserve</button></div>
      <div class="groupTitle">Test jackpots</div>
      <div class="row"><button id="dgMiss" title="Shift + click adds 20 missed balls">Add miss</button><button id="dgHit">Test match</button></div>
      <div class="row"><button id="dgChance">JP Chance</button><button id="dgExChance">EXJP Chance</button></div>
      <div class="row"><button id="dgJP">Force JP</button><button id="dgEXJP">Force EXJP</button></div>
      <div id="dgReels">
        <div class="row"><button id="dgRegular" title="Watch a regular pair pay 4 balls">Regular 776</button><button id="dgRush" title="Spin 888 for 33 balls and 10 seconds of rush">Rush 888</button></div>
        <div class="row"><button id="dgStart" title="Catch START for 2 balls and a spin, even during rush">Catch START</button><button id="dgZeroJP" title="Show 0 + 0 + 0 paying zero balls in JP Chance">JP 000</button></div>
        <div class="row"><button id="dgSum" title="Show 2 + 8 + 4 on the JP Chance reels">Test sum · 284</button><button id="dgNumber" title="Show 999 followed by 405 on the EXJP reels">Test 999 → 405</button></div>
        <div class="row"><button id="dgNear" title="Test a third-reel miss paying 20 balls in JP Chance">JP 776</button><button id="dgNearEx" title="Test a third-reel miss paying 778 balls in EXJP Chance">Test 999 → 778</button></div>
        <div class="row"><button id="dgSeven" title="Show 007 paying 7 balls in EXJP Chance">Test 007</button><button id="dgZero" title="Show 000 paying zero balls in EXJP Chance">EXJP 000</button></div>
      </div>
      <button id="dgRestore">Reset simulation</button>
      <p class="fine" id="dgNotice">Changing the simulation starts a separate test session. Your regular game stays saved.</p>
    </div>
    <div id="observer" hidden>Read-only during online matches</div>
    <div class="groupTitle">Recent events</div>
    <div id="events" class="mono"></div>
  </div>
</aside>`;
