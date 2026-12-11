/* KapiPasta - Unity: lekcje.
   Każda lekcja: scena (obiekty w jednostkach Unity), kod startowy, rozwiązanie wzorcowe
   i test, który kompiluje skrypt, uruchamia grę bez ekranu (z „wciśniętymi” klawiszami)
   i sprawdza ZACHOWANIE — każde działające rozwiązanie jest dobre. */
(function (root) {
  'use strict';
  const CS = root.CS || (typeof require !== 'undefined' ? require('./csharp.js') : null);

  const CATS = [
    ['start', 'Pierwsze kroki'], ['typy', 'Zmienne i typy'], ['ruch', 'Wejście i ruch'], ['fizyka', 'Fizyka i kolizje'],
    ['prefaby', 'Prefaby'], ['petle', 'Kolekcje i pętle'], ['korutyny', 'Korutyny'], ['ui', 'UI i zapis gry'],
    ['plat', 'Prototyp: platformówka'], ['bh', 'Prototyp: bullet hell'], ['bv', 'Prototyp: bullet heaven'],
    ['dc', 'Prototyp: dungeon crawler'], ['sl', 'Prototyp: soulslike 3D']
  ];

  /* ---------- obiekty sceny (jednostki Unity: 1 = 40 px, środek ekranu = 0,0, Y w górę) ---------- */
  const LOOK = {
    capy: [1.1, 0.75], knight: [1.1, 0.85], leaf: [0.65, 0.55], rock: [0.8, 0.7], pond: [3.2, 2], caiman: [1.65, 0.6], melon: [0.7, 0.6],
    flag: [0.5, 1.1], bush: [1.1, 0.8], coin: [0.45, 0.45], bullet: [0.3, 0.3], gem: [0.35, 0.45], wall: [1, 1], door: [1, 1], key: [0.7, 0.35],
    fire: [0.9, 1.1], bat: [0.9, 0.5], orb: [0.32, 0.32], ground: [16, 1], spikes: [1.2, 0.4], boss: [2.2, 0.8], spawner: [0.8, 0.8]
  };
  const O = (name, look, x, y, extra) => Object.assign({ name, look, pos: [x, y, 0], size: (extra && extra.size) || LOOK[look] || [1, 1] }, extra || {});
  const O3 = (name, look, x, z, extra) => Object.assign(O(name, look, x, 0, extra), { pos: [x, 0, z] });
  const CAPY = (x, y, extra) => O('Kapibara', 'capy', x, y, Object.assign({ tag: 'Player', rb: { gravity: 0 }, col: { size: [1, 0.7] }, script: true }, extra || {}));
  const UI = (name, x, y, text, extra) => Object.assign({ name, ui: Object.assign({ x, y, text, size: 22 }, extra || {}) });
  const T = (name, look, x, y, tag, extra) => O(name, look, x, y, Object.assign({ tag, col: { trigger: true } }, extra || {}));
  const SOLID = (name, look, x, y, tag, extra) => O(name, look, x, y, Object.assign({ tag, col: {} }, extra || {}));

  const U = (file, body, usings) => (usings || 'using UnityEngine;\n') + '\npublic class ' + file + ' : MonoBehaviour\n{\n' + body.replace(/^\n/, '').replace(/\s+$/, '') + '\n}\n';
  const MOVE_TOP = `    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.Translate(new Vector3(h, v, 0f) * speed * Time.deltaTime);
    }`;

  /* ---------- uruchamianie testów ---------- */
  const fileOf = (L) => L.file || 'KapibaraController';
  function errText(e, file) {
    if (e.kind === 'runtime') return e.code + ': ' + e.message + (e.line ? ' (' + file + '.cs, linia ' + e.line + ')' : '');
    return file + '.cs(' + e.line + '): error ' + e.code + ': ' + e.message;
  }
  let USER_OV = null;
  function run(L, code, o) {
    o = o || {};
    let prog;
    try { prog = CS.compile(code, { fileName: fileOf(L) }); } catch (e) { if (e instanceof CS.CSErr) return { cerr: e }; throw e; }
    const w = new CS.World(prog, L.scene, { prefs: o.prefs || {}, overrides: Object.assign({}, o.ovUser || USER_OV || {}, o.ov || {}), seed: o.seed, each: o.each });
    const fps = o.fps || 60, dt = 1 / fps, n = Math.round((o.T || 3) * fps);
    for (let i = 0; i < n; i++) {
      const keys = o.keys ? o.keys(w.t, w) : [];
      if (!w.step(dt, keys)) break;
      if (o.stop && o.stop(w)) break;
    }
    return w;
  }
  const ok = (msg) => ({ ok: true, msg });
  const no = (msg, line) => ({ ok: false, msg, line });
  function bad(w, L) {
    const e = w.cerr || w.err;
    if (!e) return null;
    return no((w.cerr ? 'Błąd kompilacji — ' : 'Błąd w czasie gry — ') + errText(e, fileOf(L)), e.line);
  }
  const logs = (w) => w.logs.filter(l => l.kind !== 'warn-sys').map(l => l.msg);
  const near = (a, b, eps) => Math.abs(a - b) <= eps;
  const hold = (key, from, to) => (t) => (t >= from && t < to ? [key] : []);
  const taps = (key, times, dur) => (t) => times.some(s => t >= s && t < s + (dur || 0.08)) ? [key] : [];
  const join = (...fs) => (t, w) => [].concat(...fs.map(f => f(t, w)));
  function toward(w, tx, ty, eps) {
    const p = w.host.pos, k = [], e = eps || 0.12, y = w.mode3d ? p.z : p.y;
    if (tx - p.x > e) k.push('RightArrow'); else if (p.x - tx > e) k.push('LeftArrow');
    if (ty - y > e) k.push('UpArrow'); else if (y - ty > e) k.push('DownArrow');
    return k;
  }
  const clones = (w, tag) => w.objs.filter(g => g.clone && !g.destroyed && (!tag || g.tag === tag));
  const fmt = (n) => (Math.round(n * 100) / 100).toString();
  const pl = (n, one, few, many) => n + ' ' + (n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? few : many);

  const L = [];
  const lesson = (o) => L.push(o);

  /* =================== PIERWSZE KROKI =================== */
  lesson({
    id: 'witaj', cat: 'start', title: 'Pierwszy skrypt', topics: 'MonoBehaviour, Start(), Debug.Log',
    goal: 'Naciśnij <b>Play</b> (▶ na górze). Skrypt <code>KapibaraController</code> jest przypięty do obiektu Kapibara, więc Unity wywoła jego funkcję <code>Start()</code>, a ta wypisze powitanie w oknie <b>Console</b>. Potem zmień tekst na własny.',
    concepts: [
      ['Skrypt = komponent', 'Klasa dziedzicząca po MonoBehaviour to komponent. Przypinasz ją do obiektu w Inspectorze i od tej chwili działa na tym obiekcie.'],
      ['Start()', 'Unity wywołuje ją sama, raz, tuż przed pierwszą klatką gry. Nie musisz jej nigdzie wywoływać.'],
      ['Debug.Log(…)', 'Wypisuje wiadomość w oknie Console. To Twoje najlepsze narzędzie do sprawdzania, co robi kod.']
    ],
    examples: [
      ['Kilka wiadomości', 'void Start()\n{\n    Debug.Log("Pierwsza linia");\n    Debug.Log("Druga linia");\n}'],
      ['Ostrzeżenie i błąd (żółte i czerwone w konsoli)', 'Debug.LogWarning("Uwaga, kajman!");\nDebug.LogError("Coś poszło nie tak");'],
      ['Nazwa obiektu, na którym działa skrypt', 'Debug.Log("Działam na: " + gameObject.name);']
    ],
    tasks: ['Zmień tekst powitania na zdanie o sobie.', 'Dodaj drugą linię Debug.LogWarning i zobacz żółtą ikonę w konsoli.', 'Napisz debug.log małymi literami i przeczytaj błąd CS0103 — wielkość liter w C# ma znaczenie.'],
    hints: ['Nic nie musisz zmieniać, żeby zaliczyć — wystarczy uruchomić. Ale zmień tekst, to Twój skrypt!', 'Każda instrukcja w C# kończy się średnikiem ; a tekst jest w cudzysłowie "…".'],
    scene: { view: 'meadow', objects: [CAPY(0, 0), O('Staw', 'pond', 4.5, 2.5)] },
    starter: U('KapibaraController', `
    // Start() uruchamia się raz, na początku gry
    void Start()
    {
        Debug.Log("Cześć, Unity! Tu kapibara.");
    }`),
    solution: U('KapibaraController', `
    void Start()
    {
        Debug.Log("Cześć, Unity! Tu kapibara Kapi.");
    }`),
    input: 'Bez sterowania',
    check(code, ctx) {
      const w = run(this, code, { T: 0.5, ovUser: ctx && ctx.ov }); const b = bad(w, this); if (b) return b;
      const lg = logs(w);
      if (!lg.length) return no('Konsola jest pusta. W Start() musi być Debug.Log("…");');
      return ok('Skrypt działa! Konsola pokazała: „' + lg[0] + '”.');
    }
  });

  lesson({
    id: 'start-update', cat: 'start', title: 'Start() i Update()', topics: 'Start, Update, klatka',
    goal: 'Policz klatki gry. <code>Start()</code> działa raz, a <code>Update()</code> — w <b>każdej klatce</b>. Przenieś <code>frames++</code> do <code>Update()</code>, żeby pole <code>frames</code> rosło przez całą grę (zobaczysz to w Inspectorze).',
    concepts: [
      ['Klatka (frame)', 'Gra rysuje obraz wiele razy na sekundę (np. 60 FPS). Każde narysowanie to jedna klatka.'],
      ['Update()', 'Unity wywołuje ją raz na klatkę. Tu sprawdzasz klawisze i ruszasz obiektami.'],
      ['Pole public', 'public int frames widać w Inspectorze. W trybie Play możesz patrzeć, jak się zmienia.']
    ],
    examples: [
      ['Coś raz, coś w kółko', 'void Start()\n{\n    Debug.Log("Raz na początku");\n}\n\nvoid Update()\n{\n    Debug.Log("W każdej klatce!");\n}'],
      ['Wiadomość co 60 klatek', 'void Update()\n{\n    frames++;\n    if (frames % 60 == 0)\n    {\n        Debug.Log("Minęło " + frames + " klatek");\n    }\n}'],
      ['Numer klatki od Unity', 'Debug.Log(Time.frameCount);']
    ],
    tasks: ['Wypisuj w konsoli numer klatki co 30 klatek.', 'Włącz Collapse w konsoli i zobacz, jak zwija powtarzające się wiadomości.', 'Policz, ile klatek mija w 2 sekundy gry.'],
    hints: ['Zmienna frames ma rosnąć cały czas — więc frames++ musi być w funkcji, która działa w każdej klatce.', 'void Update()\n{\n    frames++;\n}\nA w Start() zostaw tylko Debug.Log("Start!");'],
    scene: { view: 'meadow', objects: [CAPY(0, 0)] },
    starter: U('KapibaraController', `
    public int frames = 0;

    void Start()
    {
        Debug.Log("Start!");
        frames++;
    }

    void Update()
    {
        // co tu wpisać, żeby liczyć każdą klatkę?
    }`),
    solution: U('KapibaraController', `
    public int frames = 0;

    void Start()
    {
        Debug.Log("Start!");
    }

    void Update()
    {
        frames++;
    }`),
    input: 'Bez sterowania',
    check(code, ctx) {
      const w = run(this, code, { T: 1, ovUser: ctx && ctx.ov }); const b = bad(w, this); if (b) return b;
      const f = w.field('frames');
      if (f === undefined) return no('Brakuje pola public int frames.');
      if (logs(w).filter(x => x === 'Start!').length !== 1) return no('„Start!” ma się pojawić w konsoli dokładnie raz — zostaw Debug.Log("Start!") w Start().');
      if (f < 55) return no('Po 1 sekundzie frames = ' + f + ', a powinno być około 60. Licznik musi rosnąć w Update().');
      if (f > 65) return no('frames = ' + f + ' po 1 sekundzie — za dużo. Dodawaj 1 raz na klatkę.');
      return ok('W 1 sekundę minęło ' + f + ' klatek. Start() zadziałał raz, Update() — w każdej klatce.');
    }
  });

  lesson({
    id: 'transform', cat: 'start', title: 'Transform i pozycja', topics: 'transform.position, Vector3, oś Y w górę',
    goal: 'Ustaw kapibarę w <b>stawie</b> (prawy górny róg). W Unity punkt (0, 0) to <b>środek</b> ekranu, X rośnie w prawo, a <b>Y rośnie w górę</b>. Kursor nad sceną pokazuje współrzędne.',
    concepts: [
      ['Transform', 'Każdy obiekt ma komponent Transform: pozycję, obrót i skalę. W kodzie: transform.'],
      ['Vector3', 'Trzy liczby (x, y, z). W grze 2D z zostaje 0. new Vector3(2f, 1f, 0f) to punkt 2 w prawo i 1 w górę.'],
      ['Jednostki', 'Unity liczy w jednostkach, nie pikselach. Tu widać 16 × 10 jednostek: X od −8 do 8, Y od −5 do 5.']
    ],
    examples: [
      ['Lewy dolny róg', 'transform.position = new Vector3(-7f, -4f, 0f);'],
      ['Środek ekranu', 'transform.position = Vector3.zero;'],
      ['Odczyt pozycji', 'Debug.Log("Jestem w x = " + transform.position.x + ", y = " + transform.position.y);']
    ],
    tasks: ['Postaw kapibarę w każdym rogu ekranu po kolei.', 'Wypisz w konsoli pozycję kapibary po zmianie.', 'Spróbuj transform.position.x = 5f; i przeczytaj błąd CS1612 — dlaczego tak nie wolno?'],
    hints: ['Staw jest w prawym górnym rogu: x dodatnie, y dodatnie. Najedź kursorem na staw, żeby odczytać współrzędne.', 'transform.position = new Vector3(4.5f, 2.5f, 0f);'],
    scene: { view: 'meadow', objects: [CAPY(0, 0), O('Staw', 'pond', 4.5, 2.5, { tag: 'Water' }), O('Kamień', 'rock', -4.5, -2.5)], tags: ['Water'] },
    starter: U('KapibaraController', `
    void Start()
    {
        // kapibara ląduje w lewym dolnym rogu — popraw liczby
        transform.position = new Vector3(-4.5f, -2.5f, 0f);
    }`),
    solution: U('KapibaraController', `
    void Start()
    {
        transform.position = new Vector3(4.5f, 2.5f, 0f);
    }`),
    input: 'Bez sterowania',
    check(code, ctx) {
      const w = run(this, code, { T: 0.3, ovUser: ctx && ctx.ov }); const b = bad(w, this); if (b) return b;
      const p = w.host.pos;
      if (((p.x - 4.5) / 1.6) ** 2 + ((p.y - 2.5) / 1) ** 2 > 1) {
        const hint = p.x > 0 && p.y < 0 ? ' Y rośnie w górę — staw ma dodatnie y.' : p.x < 0 ? ' Staw jest po prawej — x musi być dodatnie.' : '';
        return no('Kapibara stoi w (' + fmt(p.x) + ', ' + fmt(p.y) + '), a staw jest około (4.5, 2.5).' + hint);
      }
      return ok('Kapibara pływa w stawie w punkcie (' + fmt(p.x) + ', ' + fmt(p.y) + ').');
    }
  });

  lesson({
    id: 'deltatime', cat: 'start', title: 'Time.deltaTime', topics: 'Translate, deltaTime, FPS',
    goal: 'Kapibara ma iść w prawo z prędkością <b>2 jednostki na sekundę</b> — tak samo na wolnym (30 FPS) i szybkim (144 FPS) komputerze. Teraz przesuwa się o 2 jednostki <i>na klatkę</i>, czyli ucieka z ekranu.',
    concepts: [
      ['Time.deltaTime', 'Czas od poprzedniej klatki w sekundach (np. 0.0167 przy 60 FPS). Ruch × deltaTime = ruch na sekundę.'],
      ['transform.Translate', 'Przesuwa obiekt o podany wektor względem jego obecnej pozycji.'],
      ['Niezależność od FPS', 'Bez deltaTime gra działa dwa razy szybciej na komputerze, który ma dwa razy więcej FPS.']
    ],
    examples: [
      ['Ruch w górę 3 j/s', 'transform.Translate(Vector3.up * 3f * Time.deltaTime);'],
      ['To samo przez position', 'transform.position += Vector3.right * speed * Time.deltaTime;'],
      ['Obrót 90° na sekundę', 'transform.Rotate(0f, 0f, 90f * Time.deltaTime);']
    ],
    tasks: ['Zmień speed w Inspectorze na 5 i zobacz efekt bez zmiany kodu.', 'Niech kapibara idzie po skosie w prawo i w górę.', 'Wypisz Time.deltaTime w konsoli i porównaj z 1/60.'],
    hints: ['Pomnóż ruch przez Time.deltaTime — wtedy speed oznacza jednostki na sekundę.', 'transform.Translate(Vector3.right * speed * Time.deltaTime);'],
    scene: { view: 'meadow', objects: [CAPY(-6, 0), O('Staw', 'pond', 5, -2.5)] },
    starter: U('KapibaraController', `
    public float speed = 2f;

    void Update()
    {
        transform.Translate(Vector3.right * speed);
    }`),
    solution: U('KapibaraController', `
    public float speed = 2f;

    void Update()
    {
        transform.Translate(Vector3.right * speed * Time.deltaTime);
    }`),
    input: 'Bez sterowania',
    check(code, ctx) {
      const res = [];
      for (const fps of [30, 144]) {
        const w = run(this, code, { T: 2, fps, ov: { speed: 2 } }); const b = bad(w, this); if (b) return b;
        res.push([fps, w.host.pos.x + 6]);
      }
      for (const [fps, d] of res) if (!near(d, 4, 0.25)) return no('Przy ' + fps + ' FPS kapibara przeszła w 2 s ' + fmt(d) + ' j., a powinna 4 j. (2 j/s × 2 s).' + (d > 10 ? ' Pomnóż ruch przez Time.deltaTime.' : ''));
      return ok('Przy 30 i 144 FPS kapibara przeszła tyle samo: ' + fmt(res[0][1]) + ' i ' + fmt(res[1][1]) + ' j. w 2 sekundy.');
    }
  });

  /* =================== ZMIENNE I TYPY =================== */
  lesson({
    id: 'int-float', cat: 'typy', title: 'int, float i literka f', topics: 'int, float, double, f',
    goal: 'Skrypt się nie kompiluje — w konsoli są <b>czerwone błędy</b>. Napraw oba deklaracje tak, żeby <code>speed</code> wynosiło 2.5, a <code>lives</code> — 3. Unity nie uruchomi gry, dopóki jest choć jeden błąd kompilacji.',
    concepts: [
      ['int', 'Liczba całkowita: 3, −10, 0. Bez części ułamkowej.'],
      ['float', 'Liczba z ułamkiem w Unity: 2.5f. Literka f na końcu jest obowiązkowa!'],
      ['double', 'Samo 2.5 (bez f) to w C# typ double. Unity używa float, więc kompilator każe dopisać f.']
    ],
    examples: [
      ['Poprawne deklaracje', 'int coins = 10;\nfloat speed = 3.5f;\nfloat gravity = 9.81f;\nfloat jump = 5;      // int pasuje do float'],
      ['Liczba całkowita do float — OK', 'float timer = 0;'],
      ['Float do int — trzeba zaokrąglić', 'int whole = Mathf.RoundToInt(2.7f);   // 3\nint cut = (int)2.7f;                   // 2']
    ],
    tasks: ['Dodaj pole public float jumpForce = 6.5f; i zobacz je w Inspectorze.', 'Wpisz int x = 2.5f; i przeczytaj komunikat błędu.', 'Wypisz w konsoli (int)7.9f i Mathf.RoundToInt(7.9f) — czym się różnią?'],
    hints: ['Liczba z kropką bez f to double. Do float dopisz f: 2.5f.', 'lives jest typu int — liczba całkowita, bez kropki: 3.'],
    scene: { view: 'meadow', objects: [CAPY(0, 0)] },
    starter: U('KapibaraController', `
    public float speed = 2.5;
    public int lives = 3.0;

    void Start()
    {
        Debug.Log("Prędkość: " + speed + ", życia: " + lives);
    }`),
    solution: U('KapibaraController', `
    public float speed = 2.5f;
    public int lives = 3;

    void Start()
    {
        Debug.Log("Prędkość: " + speed + ", życia: " + lives);
    }`),
    input: 'Bez sterowania',
    check(code) {
      const w = run(this, code, { T: 0.2 }); const b = bad(w, this); if (b) return b;
      const s = w.field('speed'), l = w.field('lives');
      if (s === undefined || l === undefined) return no('Zostaw pola speed i lives.');
      if (w.prog.fields.speed.type !== 'float') return no('speed ma być typu float.');
      if (w.prog.fields.lives.type !== 'int') return no('lives ma być typu int (życia liczymy w całości).');
      if (!near(s, 2.5, 1e-6)) return no('speed = ' + s + ', a ma być 2.5.');
      if (l !== 3) return no('lives = ' + l + ', a ma być 3.');
      return ok('Kompiluje się! speed = 2.5 (float), lives = 3 (int).');
    }
  });

  lesson({
    id: 'dzielenie', cat: 'typy', title: 'Dzielenie liczb całkowitych', topics: 'int / int, rzutowanie (float)',
    goal: 'Kapibara zjadła 7 liści w 2 dni. Średnia to 3.5, ale skrypt wypisuje <b>3</b>. Popraw obliczenie, żeby konsola pokazała prawdziwą średnią — dla dowolnych wartości z Inspectora.',
    concepts: [
      ['int / int = int', 'Gdy obie liczby są całkowite, C# obcina wynik: 7 / 2 = 3, a nie 3.5. Nawet jeśli zapisujesz go do float!'],
      ['Rzutowanie (float)', '(float)leavesEaten zamienia liczbę na float przed dzieleniem — wtedy wynik ma część ułamkową.'],
      ['Kolejność', '(float)(7 / 2) to wciąż 3 — najpierw dzielenie int, potem zamiana. Rzutuj przed dzieleniem.']
    ],
    examples: [
      ['Trzy sposoby na 3.5', 'float a = (float)7 / 2;\nfloat b = 7f / 2;\nfloat c = 7 / 2f;'],
      ['Procent zebranych liści', 'float percent = (float)collected / total * 100f;'],
      ['Reszta z dzielenia', 'int rest = 7 % 2;   // 1\nbool even = number % 2 == 0;']
    ],
    tasks: ['Policz procent zjedzonych liści z 20 i wypisz go z jednym miejscem po przecinku (ToString("F1")).', 'Wypisz 10 / 4 i 10f / 4 — co wyjdzie?', 'Sprawdź w Inspectorze days = 0. Co się stanie i dlaczego?'],
    hints: ['Zamień jedną z liczb na float, zanim podzielisz.', 'float average = (float)leavesEaten / days;'],
    scene: { view: 'meadow', objects: [CAPY(0, 0), O('Liść', 'leaf', 2, 1), O('Liść ', 'leaf', -2, -1)] },
    starter: U('KapibaraController', `
    public int leavesEaten = 7;
    public int days = 2;

    void Start()
    {
        float average = leavesEaten / days;
        Debug.Log("Średnio liści dziennie: " + average);
    }`),
    solution: U('KapibaraController', `
    public int leavesEaten = 7;
    public int days = 2;

    void Start()
    {
        float average = (float)leavesEaten / days;
        Debug.Log("Średnio liści dziennie: " + average);
    }`),
    input: 'Bez sterowania',
    check(code) {
      for (const [e, d, want] of [[7, 2, '3.5'], [9, 4, '2.25']]) {
        const w = run(this, code, { T: 0.2, ov: { leavesEaten: e, days: d } }); const b = bad(w, this); if (b) return b;
        const lg = logs(w).find(x => /Średnio/.test(x));
        if (!lg) return no('W konsoli brakuje linii „Średnio liści dziennie: …”.');
        const m = /(-?\d+(?:[.,]\d+)?)\s*$/.exec(lg);
        if (!m || m[1].replace(',', '.') !== want) return no('Dla ' + e + ' liści w ' + d + ' dni konsola pokazała „' + lg + '”, a średnia to ' + want + '.' + (m && !m[1].includes('.') ? ' Wynik został obcięty — to dzielenie int przez int.' : ''));
      }
      return ok('Średnia jest dokładna: 7 / 2 = 3.5 i 9 / 4 = 2.25.');
    }
  });

  lesson({
    id: 'tekst', cat: 'typy', title: 'Tekst i interpolacja', topics: 'string, +, $"…{zmienna}"',
    goal: 'Wypisz dokładnie: <code>Kapibara Kapi: wiek 4, waga 52.5 kg</code> — z wartości pól. Teraz brakuje spacji. Najwygodniej użyć tekstu z <code>$</code>: <code>$"…{zmienna}…"</code>.',
    concepts: [
      ['string', 'Tekst w cudzysłowie: "Kapi". Łączysz go znakiem +.'],
      ['Spacje', '"Kapibara" + kapiName daje „KapibaraKapi” — spację musisz dopisać sam.'],
      ['Interpolacja $""', '$"Wiek {age}" wstawia wartość zmiennej w miejsce {age}. Czytelniej niż wiele plusów.']
    ],
    examples: [
      ['Łączenie plusem', 'Debug.Log("Punkty: " + score + " / " + maxScore);'],
      ['Interpolacja', 'Debug.Log($"Poziom {level}, życia {lives}");'],
      ['Format liczby: 1 miejsce po przecinku', 'Debug.Log($"Czas: {time:F1} s");\nDebug.Log("Czas: " + time.ToString("F1"));']
    ],
    tasks: ['Dodaj pole bool isHungry i dopisz do zdania „głodna: True/False”.', 'Wypisz imię wielkimi literami: kapiName.ToUpper().', 'Pokaż wagę z dwoma miejscami po przecinku ({weight:F2}).'],
    hints: ['Każdy kawałek tekstu potrzebuje spacji po obu stronach liczby: "Kapibara " + kapiName + ": wiek " + …', 'Debug.Log($"Kapibara {kapiName}: wiek {age}, waga {weight} kg");'],
    scene: { view: 'meadow', objects: [CAPY(0, 0)] },
    starter: U('KapibaraController', `
    public string kapiName = "Kapi";
    public int age = 4;
    public float weight = 52.5f;

    void Start()
    {
        Debug.Log("Kapibara" + kapiName + ":wiek" + age + ",waga" + weight + "kg");
    }`),
    solution: U('KapibaraController', `
    public string kapiName = "Kapi";
    public int age = 4;
    public float weight = 52.5f;

    void Start()
    {
        Debug.Log($"Kapibara {kapiName}: wiek {age}, waga {weight} kg");
    }`),
    input: 'Bez sterowania',
    check(code) {
      for (const [n, a, wt] of [['Kapi', 4, 52.5], ['Bubu', 7, 48.25]]) {
        const w = run(this, code, { T: 0.2, ov: { kapiName: n, age: a, weight: wt } }); const b = bad(w, this); if (b) return b;
        const want = 'Kapibara ' + n + ': wiek ' + a + ', waga ' + wt + ' kg';
        const lg = logs(w);
        if (!lg.includes(want)) return no('Dla imienia „' + n + '” konsola ma pokazać „' + want + '”, a pokazała: „' + (lg[0] || '(nic)') + '”.' + (lg[0] && lg[0].replace(/\s/g, '') === want.replace(/\s/g, '') ? ' Sprawdź spacje.' : ''));
      }
      return ok('Zdanie jest poprawne i bierze wartości z pól (sprawdzone też dla kapibary Bubu).');
    }
  });

  lesson({
    id: 'warunki', cat: 'typy', title: 'bool, if i else if', topics: 'if, else if, else, porównania',
    goal: 'Na podstawie pola <code>hunger</code> (0–100) wypisz: poniżej 30 — <code>Najedzona</code>, od 30 do 69 — <code>Głodna</code>, od 70 — <code>Bardzo głodna!</code>. Test sprawdzi kilka wartości z Inspectora.',
    concepts: [
      ['bool', 'Prawda albo fałsz: true / false. Porównanie (hunger < 30) daje bool.'],
      ['if / else if / else', 'C# sprawdza warunki od góry i wykonuje pierwszy pasujący blok. Pozostałe pomija.'],
      ['Granice', '< 30 nie obejmuje 30. Dla „od 70” użyj >= 70 albo dobrej kolejności else if.']
    ],
    examples: [
      ['Zmienna bool', 'bool isHungry = hunger >= 30;\nif (isHungry)\n{\n    Debug.Log("Szukam liści");\n}'],
      ['Łączenie warunków', 'if (hunger > 50 && nearPond)\n{\n    Debug.Log("Idę jeść nad staw");\n}'],
      ['Zaprzeczenie', 'if (!isHungry)\n{\n    Debug.Log("Drzemka");\n}']
    ],
    tasks: ['Dodaj czwarty poziom: dokładnie 0 — „Pełniutka”.', 'Dodaj bool isTired i wypisz „Zmęczona i głodna”, gdy oba są prawdą.', 'Ustaw [Range(0, 100)] nad polem i przesuń suwak w Inspectorze.'],
    hints: ['Potrzebujesz trzech gałęzi: if (hunger < 30) … else if (hunger < 70) … else …', 'if (hunger < 30) Debug.Log("Najedzona");\nelse if (hunger < 70) Debug.Log("Głodna");\nelse Debug.Log("Bardzo głodna!");'],
    scene: { view: 'meadow', objects: [CAPY(0, 0), O('Liść', 'leaf', 3, 1)] },
    starter: U('KapibaraController', `
    [Range(0, 100)]
    public int hunger = 50;

    void Start()
    {
        if (hunger < 30)
        {
            Debug.Log("Najedzona");
        }
        else
        {
            Debug.Log("Głodna");
        }
    }`),
    solution: U('KapibaraController', `
    [Range(0, 100)]
    public int hunger = 50;

    void Start()
    {
        if (hunger < 30)
        {
            Debug.Log("Najedzona");
        }
        else if (hunger < 70)
        {
            Debug.Log("Głodna");
        }
        else
        {
            Debug.Log("Bardzo głodna!");
        }
    }`),
    input: 'Bez sterowania',
    check(code) {
      for (const [h, want] of [[10, 'Najedzona'], [30, 'Głodna'], [69, 'Głodna'], [70, 'Bardzo głodna!'], [95, 'Bardzo głodna!']]) {
        const w = run(this, code, { T: 0.2, ov: { hunger: h } }); const b = bad(w, this); if (b) return b;
        const lg = logs(w);
        if (lg.length !== 1 || lg[0] !== want) return no('Dla hunger = ' + h + ' konsola ma pokazać tylko „' + want + '”, a pokazała: ' + (lg.length ? lg.map(x => '„' + x + '”').join(', ') : '(nic)') + '.');
      }
      return ok('Wszystkie progi działają: 10, 30, 69, 70 i 95.');
    }
  });

  /* =================== WEJŚCIE I RUCH =================== */
  lesson({
    id: 'getkey', cat: 'ruch', title: 'Input.GetKey', topics: 'Input.GetKey, KeyCode, 4 kierunki',
    goal: 'Kapibara jeździ tylko w prawo. Dodaj pozostałe <b>trzy kierunki</b> strzałkami. Kliknij w okno Game i sprawdź sam — potem naciśnij Sprawdź.',
    concepts: [
      ['Input.GetKey(KeyCode.X)', 'true, dopóki klawisz jest trzymany. Idealne do ciągłego ruchu.'],
      ['KeyCode', 'Lista klawiszy: KeyCode.LeftArrow, KeyCode.Space, KeyCode.W… Literówkę wyłapie kompilator.'],
      ['Wektory kierunków', 'Vector3.right, left, up, down to gotowe wektory o długości 1.']
    ],
    examples: [
      ['Sterowanie WASD', 'if (Input.GetKey(KeyCode.W))\n{\n    transform.Translate(Vector3.up * speed * Time.deltaTime);\n}'],
      ['Sprint z Shiftem', 'float s = Input.GetKey(KeyCode.LeftShift) ? speed * 2f : speed;'],
      ['Dwa klawisze na jeden kierunek', 'if (Input.GetKey(KeyCode.LeftArrow) || Input.GetKey(KeyCode.A))\n{\n    transform.Translate(Vector3.left * speed * Time.deltaTime);\n}']
    ],
    tasks: ['Dodaj sterowanie WASD obok strzałek.', 'Dodaj sprint: Shift podwaja prędkość.', 'Co się stanie, gdy trzymasz lewo i prawo naraz? Sprawdź.'],
    hints: ['Skopiuj blok if dla prawej strzałki trzy razy i zmień KeyCode oraz kierunek.', 'if (Input.GetKey(KeyCode.LeftArrow))\n{\n    transform.Translate(Vector3.left * speed * Time.deltaTime);\n}'],
    scene: { view: 'meadow', objects: [CAPY(0, 0), O('Staw', 'pond', 5.5, 3.2), O('Kamień', 'rock', -5, -3)] },
    starter: U('KapibaraController', `
    public float speed = 4f;

    void Update()
    {
        if (Input.GetKey(KeyCode.RightArrow))
        {
            transform.Translate(Vector3.right * speed * Time.deltaTime);
        }
        // dodaj: lewo, góra, dół
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;

    void Update()
    {
        if (Input.GetKey(KeyCode.RightArrow))
        {
            transform.Translate(Vector3.right * speed * Time.deltaTime);
        }
        if (Input.GetKey(KeyCode.LeftArrow))
        {
            transform.Translate(Vector3.left * speed * Time.deltaTime);
        }
        if (Input.GetKey(KeyCode.UpArrow))
        {
            transform.Translate(Vector3.up * speed * Time.deltaTime);
        }
        if (Input.GetKey(KeyCode.DownArrow))
        {
            transform.Translate(Vector3.down * speed * Time.deltaTime);
        }
    }`),
    input: 'Strzałki',
    check(code) {
      const dirs = [['RightArrow', 1, 0, 'w prawo'], ['LeftArrow', -1, 0, 'w lewo'], ['UpArrow', 0, 1, 'w górę'], ['DownArrow', 0, -1, 'w dół']];
      for (const [k, dx, dy, name] of dirs) {
        const w = run(this, code, { T: 0.6, keys: hold(k, 0.05, 0.55), ov: { speed: 4 } }); const b = bad(w, this); if (b) return b;
        const p = w.host.pos;
        if (!near(p.x, dx * 2, 0.3) || !near(p.y, dy * 2, 0.3)) return no('Strzałka ' + name + ': kapibara jest w (' + fmt(p.x) + ', ' + fmt(p.y) + '), a powinna przejechać 2 j. ' + name + '.');
      }
      return ok('Wszystkie 4 kierunki działają z prędkością 4 j/s.');
    }
  });

  lesson({
    id: 'axis', cat: 'ruch', title: 'Osie i ruch po skosie', topics: 'GetAxisRaw, normalized',
    goal: 'Ruch przez osie <code>Horizontal</code> i <code>Vertical</code> działa, ale <b>po skosie kapibara jest szybsza</b> (√2 ≈ 1.41 raza). Spraw, żeby w każdym kierunku jechała tak samo: 4 j/s.',
    concepts: [
      ['Input.GetAxisRaw("Horizontal")', '−1 (lewo / A), 0 albo 1 (prawo / D). Jedna linijka zamiast czterech if-ów.'],
      ['Długość wektora', 'Wektor (1, 1) ma długość √2 ≈ 1.41, a nie 1. Dlatego skos jest szybszy.'],
      ['.normalized', 'Ten sam kierunek, długość 1. (0, 0) zostaje (0, 0).']
    ],
    examples: [
      ['Długość wektora', 'Vector3 d = new Vector3(1f, 1f, 0f);\nDebug.Log(d.magnitude);              // 1.414214\nDebug.Log(d.normalized.magnitude);   // 1'],
      ['Płynna oś (z rozpędem)', 'float h = Input.GetAxis("Horizontal");   // od 0 do 1 stopniowo'],
      ['Ruch zapisany krócej', 'Vector3 dir = new Vector3(h, v, 0f).normalized;\ntransform.position += dir * speed * Time.deltaTime;']
    ],
    tasks: ['Zamień GetAxisRaw na GetAxis i porównaj, jak kapibara rusza.', 'Wypisz w konsoli długość wektora ruchu po skosie przed i po normalized.', 'Dodaj sprint na Shift.'],
    hints: ['Zrób najpierw wektor kierunku, potem .normalized, a dopiero na końcu pomnóż przez speed.', 'Vector3 dir = new Vector3(h, v, 0f).normalized;\ntransform.Translate(dir * speed * Time.deltaTime);'],
    scene: { view: 'meadow', objects: [CAPY(-4, -2), O('Staw', 'pond', 5, 3)] },
    starter: U('KapibaraController', `
    public float speed = 4f;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        Vector3 dir = new Vector3(h, v, 0f);
        transform.Translate(dir * speed * Time.deltaTime);
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        Vector3 dir = new Vector3(h, v, 0f).normalized;
        transform.Translate(dir * speed * Time.deltaTime);
    }`),
    input: 'Strzałki lub WASD',
    check(code) {
      const one = (keys) => { const w = run(this, code, { T: 1.05, keys: (t) => (t >= 0.05 && t < 1.05 ? keys : []), ov: { speed: 4 } }); return w; };
      const a = one(['RightArrow']); let b = bad(a, this); if (b) return b;
      const da = Math.hypot(a.host.pos.x + 4, a.host.pos.y + 2);
      if (!near(da, 4, 0.25)) return no('W prawo kapibara przejechała w 1 s ' + fmt(da) + ' j., a powinna 4.');
      const c = one(['RightArrow', 'UpArrow']); b = bad(c, this); if (b) return b;
      const dc = Math.hypot(c.host.pos.x + 4, c.host.pos.y + 2);
      if (dc > 4.3) return no('Po skosie kapibara przejechała ' + fmt(dc) + ' j., a prosto 4. Znormalizuj wektor kierunku (.normalized).');
      if (dc < 3.7) return no('Po skosie kapibara przejechała tylko ' + fmt(dc) + ' j. — powinna 4.');
      return ok('Prosto: ' + fmt(da) + ' j., po skosie: ' + fmt(dc) + ' j. — tak samo szybko.');
    }
  });

  lesson({
    id: 'flipx', cat: 'ruch', title: 'Obracanie postaci: flipX', topics: 'SpriteRenderer, flipX, GetComponent',
    goal: 'Kapibara patrzy zawsze w prawo, nawet gdy idzie w lewo. Odwracaj jej obrazek przez <code>SpriteRenderer.flipX</code>: w lewo — odwrócona, w prawo — normalnie, a gdy stoi — <b>bez zmian</b>.',
    concepts: [
      ['SpriteRenderer', 'Komponent, który rysuje obrazek (sprite). Ma pola flipX, color, enabled.'],
      ['GetComponent<T>()', 'Pobiera inny komponent z tego samego obiektu. Rób to raz w Start() i zapamiętaj w polu.'],
      ['Stan bez zmian', 'Gdy h == 0, nie ruszaj flipX — postać ma patrzeć tam, gdzie szła.']
    ],
    examples: [
      ['Pobranie komponentu', 'SpriteRenderer sr;\n\nvoid Start()\n{\n    sr = GetComponent<SpriteRenderer>();\n}'],
      ['Kolor obrazka', 'sr.color = Color.red;\nsr.color = new Color(1f, 1f, 1f, 0.5f);   // półprzezroczysty'],
      ['Odbicie przez skalę (inny sposób)', 'transform.localScale = new Vector3(-1f, 1f, 1f);']
    ],
    tasks: ['Zmieniaj kolor kapibary na czerwony, gdy trzymasz Shift.', 'Spróbuj odbijać postać przez localScale zamiast flipX.', 'Wypisz w konsoli „Patrzę w lewo”, tylko w chwili gdy kapibara się odwraca.'],
    hints: ['if (h < 0) sr.flipX = true; else if (h > 0) sr.flipX = false;', 'Nie pisz sr.flipX = h < 0; — wtedy przy staniu kapibara zawsze odwróci się w prawo.'],
    scene: { view: 'meadow', objects: [CAPY(0, 0), O('Krzak', 'bush', -5, 2.5), O('Krzak ', 'bush', 5, -2.5)] },
    starter: U('KapibaraController', `
    public float speed = 4f;
    SpriteRenderer sr;

    void Start()
    {
        sr = GetComponent<SpriteRenderer>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.Translate(new Vector3(h, v, 0f).normalized * speed * Time.deltaTime);
        // odwróć obrazek w stronę ruchu
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    SpriteRenderer sr;

    void Start()
    {
        sr = GetComponent<SpriteRenderer>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.Translate(new Vector3(h, v, 0f).normalized * speed * Time.deltaTime);
        if (h < 0)
        {
            sr.flipX = true;
        }
        else if (h > 0)
        {
            sr.flipX = false;
        }
    }`),
    input: 'Strzałki lub WASD',
    check(code) {
      const flipped = (g) => (g.sr && g.sr.flipX) !== (g.scale.x < 0);
      let w = run(this, code, { T: 0.8, keys: hold('LeftArrow', 0.05, 0.4) }); let b = bad(w, this); if (b) return b;
      if (w.host.pos.x > -0.5) return no('Kapibara nie idzie w lewo — nie psuj ruchu.');
      if (!flipped(w.host)) return no('Po pójściu w lewo i zatrzymaniu kapibara patrzy w prawo. W lewo: sr.flipX = true; a gdy stoi — nie zmieniaj.');
      w = run(this, code, { T: 1.2, keys: join(hold('LeftArrow', 0.05, 0.4), hold('RightArrow', 0.6, 0.9)) }); b = bad(w, this); if (b) return b;
      if (flipped(w.host)) return no('Po pójściu w prawo kapibara wciąż jest odwrócona. W prawo: sr.flipX = false;');
      return ok('Kapibara patrzy tam, dokąd idzie, i nie odwraca się, gdy stoi.');
    }
  });

  /* =================== FIZYKA I KOLIZJE =================== */
  const LEAVES_ROW = [T('Liść', 'leaf', -3, 0, 'Leaf'), T('Liść (1)', 'leaf', 0, 0, 'Leaf'), T('Liść (2)', 'leaf', 3, 0, 'Leaf')];
  lesson({
    id: 'trigger', cat: 'fizyka', title: 'Wyzwalacze: zbieranie liści', topics: 'OnTriggerEnter2D, CompareTag, Destroy',
    goal: 'Gdy kapibara wejdzie w liść, liść ma <b>zniknąć</b>, a licznik <code>leaves</code> wzrosnąć. Kamień też jest wyzwalaczem, ale ma <b>zostać</b> — sprawdzaj tag. Liście mają tag <code>Leaf</code>.',
    concepts: [
      ['Is Trigger', 'Collider z zaznaczonym Is Trigger nie blokuje ruchu, tylko zgłasza wejście w niego.'],
      ['OnTriggerEnter2D(Collider2D other)', 'Unity wywołuje ją raz, gdy coś wejdzie w wyzwalacz. other to collider tamtego obiektu.'],
      ['Destroy(other.gameObject)', 'Usuwa cały obiekt. Samo Destroy(other) usunęłoby tylko jego collider — liść zostałby widoczny!']
    ],
    examples: [
      ['Wyjście z wyzwalacza', 'void OnTriggerExit2D(Collider2D other)\n{\n    Debug.Log("Wyszłam z " + other.name);\n}'],
      ['Usunięcie z opóźnieniem', 'Destroy(other.gameObject, 0.5f);'],
      ['Sprawdzenie tagu inaczej', 'if (other.gameObject.tag == "Leaf") { … }   // CompareTag jest szybsze']
    ],
    tasks: ['Dodaj tag Melon za 5 punktów (dodaj melon na scenie w pomyśle — tagi są w Inspectorze).', 'Wypisz w konsoli, ile liści zostało do zebrania.', 'Zmień Destroy(other.gameObject) na Destroy(other) i zobacz, co się stanie.'],
    hints: ['W OnTriggerEnter2D sprawdź: if (other.CompareTag("Leaf")) { … }', 'leaves++;\nDestroy(other.gameObject);'],
    scene: { view: 'meadow', tags: ['Leaf', 'Rock'], objects: [CAPY(-6, 0)].concat(LEAVES_ROW, [T('Kamień', 'rock', 5.5, 0, 'Rock')]) },
    starter: U('KapibaraController', `
    public float speed = 4f;
    public int leaves = 0;

${MOVE_TOP}

    void OnTriggerEnter2D(Collider2D other)
    {
        Debug.Log("Dotykam: " + other.name);
        // zbierz liść: policz go i usuń z gry
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public int leaves = 0;

${MOVE_TOP}

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Leaf"))
        {
            leaves++;
            Destroy(other.gameObject);
        }
    }`),
    input: 'Strzałki lub WASD',
    check(code) {
      const w = run(this, code, { T: 3.4, keys: hold('RightArrow', 0.05, 3.3), ov: { speed: 4 } }); const b = bad(w, this); if (b) return b;
      const left = w.objs.filter(g => g.tag === 'Leaf');
      const rock = w.find('Kamień');
      if (!rock) return no('Kamień zniknął! Usuwaj tylko obiekty z tagiem Leaf (CompareTag).');
      if (left.length) return no(left.some(g => !g.col) ? 'Liście straciły collider, ale nadal są na scenie. Destroy(other) usuwa tylko komponent — napisz Destroy(other.gameObject).' : 'Na scenie ' + (left.length === 1 ? 'został ' : 'zostały ') + pl(left.length, 'liść', 'liście', 'liści') + '. Usuń liść w OnTriggerEnter2D.');
      if (w.field('leaves') !== 3) return no('Liście zniknęły, ale leaves = ' + w.field('leaves') + ', a powinno być 3.');
      return ok('Kapibara zebrała 3 liście, a kamień został na miejscu.');
    }
  });

  lesson({
    id: 'rigidbody', cat: 'fizyka', title: 'Rigidbody2D i prędkość', topics: 'GetComponent, velocity, NullReferenceException',
    goal: 'Ruch ma robić <b>fizyka</b>: ustaw <code>rb.velocity</code>. Gra wyrzuca jednak <b>NullReferenceException</b> — pole <code>rb</code> jest puste. Pobierz komponent w <code>Start()</code>. Po puszczeniu klawisza kapibara ma stanąć.',
    concepts: [
      ['Rigidbody2D', 'Komponent fizyki: masa, grawitacja, prędkość. Dzięki niemu obiekt zderza się ze ścianami.'],
      ['velocity', 'Prędkość w jednostkach na sekundę. Nie mnożysz jej przez deltaTime — fizyka robi to sama.'],
      ['NullReferenceException', 'Używasz zmiennej, która nic nie wskazuje (null). Najczęstszy błąd w Unity!']
    ],
    examples: [
      ['Typowy początek skryptu', 'Rigidbody2D rb;\n\nvoid Start()\n{\n    rb = GetComponent<Rigidbody2D>();\n}'],
      ['Ruch fizyczny', 'rb.velocity = new Vector2(h, v).normalized * speed;'],
      ['Wyłączenie grawitacji z kodu', 'rb.gravityScale = 0f;']
    ],
    tasks: ['Przenieś ustawianie velocity do FixedUpdate() i sprawdź, że nadal działa.', 'Pomnóż prędkość przez 2, gdy trzymasz Shift.', 'Usuń linię z GetComponent i przeczytaj błąd — zapamiętaj go!'],
    hints: ['W Start() dopisz: rb = GetComponent<Rigidbody2D>();', 'Linia z błędem to ta, w której używasz rb. Pole jest puste, bo nikt go nie ustawił.'],
    scene: { view: 'meadow', objects: [CAPY(-5, 0, { rb: { gravity: 0 } }), O('Staw', 'pond', 4.5, 2.5)] },
    starter: U('KapibaraController', `
    public float speed = 4f;
    Rigidbody2D rb;

    void Start()
    {
        // tu czegoś brakuje...
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        rb.velocity = new Vector2(h, v).normalized * speed;
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        rb.velocity = new Vector2(h, v).normalized * speed;
    }`),
    input: 'Strzałki lub WASD',
    check(code) {
      let usedRb = false;
      const w = run(this, code, { T: 1.4, keys: hold('RightArrow', 0.05, 1.05), ov: { speed: 4 }, each: (w2) => { if (w2.t < 1 && w2.host.rb && Math.abs(w2.host.rb.vel.x) > 1) usedRb = true; } }); const b = bad(w, this); if (b) return b;
      const d = w.host.pos.x + 5;
      if (d < 3.2) return no('Kapibara przejechała tylko ' + fmt(d) + ' j. w 1 s — powinna ok. 4.');
      if (!usedRb) return no('Kapibara się rusza, ale nie przez fizykę. Ustaw rb.velocity zamiast przesuwać transform.');
      if (Math.abs(w.host.rb.vel.x) > 0.01) return no('Po puszczeniu klawisza kapibara wciąż jedzie. Gdy h = 0, velocity też ma być 0.');
      return ok('Rigidbody2D prowadzi kapibarę (' + fmt(d) + ' j. w 1 s) i zatrzymuje ją po puszczeniu klawisza.');
    }
  });

  lesson({
    id: 'kolizje', cat: 'fizyka', title: 'Kolizje ze ścianą', topics: 'OnCollisionEnter2D, Collision2D, trigger a kolizja',
    goal: 'Policz uderzenia w ścianę: przy każdym wypisz <code>Au!</code> i zwiększ <code>bumps</code>. Teraz kod jest w <code>OnTriggerEnter2D</code> — ale ściana <b>nie jest</b> wyzwalaczem, tylko twardym colliderem.',
    concepts: [
      ['Kolizja a wyzwalacz', 'Twarde collidery blokują ruch i wywołują OnCollisionEnter2D. Wyzwalacze przepuszczają i wywołują OnTriggerEnter2D.'],
      ['Collision2D', 'Informacja o zderzeniu. Obiekt to collision.gameObject.'],
      ['Warunek fizyki', 'Żeby było zderzenie, przynajmniej jeden obiekt musi mieć Rigidbody2D.']
    ],
    examples: [
      ['Szybkość zderzenia', 'void OnCollisionEnter2D(Collision2D collision)\n{\n    Debug.Log(collision.relativeVelocity.magnitude);\n}'],
      ['Koniec zderzenia', 'void OnCollisionExit2D(Collision2D collision)\n{\n    Debug.Log("Odsunęłam się od " + collision.gameObject.name);\n}'],
      ['Tag obiektu w zderzeniu', 'if (collision.gameObject.CompareTag("Wall")) { … }']
    ],
    tasks: ['Odejmij życie, gdy uderzysz w ścianę za szybko (relativeVelocity.magnitude > 3).', 'Zmień kolor kapibary na czerwony na 1 uderzenie.', 'Odznacz w myślach Rigidbody2D: dlaczego bez niego nie byłoby kolizji?'],
    hints: ['Zmień nazwę i parametr funkcji: void OnCollisionEnter2D(Collision2D collision)', 'if (collision.gameObject.CompareTag("Wall"))\n{\n    bumps++;\n    Debug.Log("Au!");\n}'],
    scene: { view: 'meadow', tags: ['Wall'], objects: [CAPY(-3, 0), SOLID('Ściana', 'wall', 3, 0, 'Wall', { size: [1, 6] }), O('Liść', 'leaf', 6, 2)] },
    starter: U('KapibaraController', `
    public float speed = 4f;
    public int bumps = 0;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        rb.velocity = new Vector2(h, v).normalized * speed;
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Wall"))
        {
            bumps++;
            Debug.Log("Au!");
        }
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public int bumps = 0;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        rb.velocity = new Vector2(h, v).normalized * speed;
    }

    void OnCollisionEnter2D(Collision2D collision)
    {
        if (collision.gameObject.CompareTag("Wall"))
        {
            bumps++;
            Debug.Log("Au!");
        }
    }`),
    input: 'Strzałki lub WASD',
    check(code) {
      const keys = join(hold('RightArrow', 0.05, 1.6), hold('LeftArrow', 1.6, 2.1), hold('RightArrow', 2.1, 3));
      const w = run(this, code, { T: 3.1, keys, ov: { speed: 4 } }); const b = bad(w, this); if (b) return b;
      if (w.host.pos.x > 2.6) return no('Kapibara przeszła przez ścianę!');
      const n = w.field('bumps');
      if (n === undefined) return no('Brakuje pola public int bumps.');
      if (n === 0) return no('Kapibara dwa razy uderzyła w ścianę, a bumps = 0. Ściana to twardy collider — potrzebujesz OnCollisionEnter2D(Collision2D collision).');
      if (n !== 2) return no('Kapibara uderzyła w ścianę 2 razy, a bumps = ' + n + '. Licz tylko początek zderzenia (Enter).');
      if (logs(w).filter(x => x === 'Au!').length !== 2) return no('W konsoli ma być „Au!” przy każdym uderzeniu (2 razy).');
      return ok('Dwa uderzenia, dwa razy „Au!”. Kolizja to nie wyzwalacz.');
    }
  });

  /* =================== PREFABY =================== */
  const LEAF_PREFAB = { look: 'leaf', size: LOOK.leaf, tag: 'Leaf', col: { trigger: true } };
  lesson({
    id: 'instantiate', cat: 'prefaby', title: 'Instantiate: sadzenie liści', topics: 'prefab, Instantiate, GetKeyDown',
    goal: 'Po wciśnięciu <b>spacji</b> kapibara ma zasadzić liść (kopię prefabu) dokładnie tam, gdzie stoi. Jedno wciśnięcie = jeden liść. Prefab jest już przypisany w Inspectorze do pola <code>leafPrefab</code>.',
    concepts: [
      ['Prefab', 'Gotowy szablon obiektu (np. liść z colliderem). Leży w Project, a w grze tworzysz jego kopie.'],
      ['Instantiate(prefab, pozycja, obrót)', 'Tworzy kopię i zwraca ją. Quaternion.identity = bez obrotu.'],
      ['GetKeyDown', 'true tylko w tej jednej klatce, w której klawisz został wciśnięty. GetKey sadziłby liść w każdej klatce!']
    ],
    examples: [
      ['Kopia nad kapibarą', 'Vector3 above = transform.position + Vector3.up;\nInstantiate(leafPrefab, above, Quaternion.identity);'],
      ['Zapamiętanie kopii', 'GameObject leaf = Instantiate(leafPrefab, transform.position, Quaternion.identity);\nleaf.name = "Mój liść";'],
      ['Kopia, która zniknie po 3 s', 'GameObject leaf = Instantiate(leafPrefab, transform.position, Quaternion.identity);\nDestroy(leaf, 3f);']
    ],
    tasks: ['Niech każdy liść znika po 5 sekundach.', 'Licz posadzone liście i wypisuj licznik.', 'Zamień GetKeyDown na GetKey i zobacz, co się dzieje w Hierarchy.'],
    hints: ['W bloku if (Input.GetKeyDown(KeyCode.Space)) dopisz Instantiate.', 'Instantiate(leafPrefab, transform.position, Quaternion.identity);'],
    scene: { view: 'meadow', tags: ['Leaf'], objects: [CAPY(-5, 0)], prefabs: { 'Liść': LEAF_PREFAB }, refs: { leafPrefab: 'Liść' } },
    starter: U('KapibaraController', `
    public float speed = 4f;
    public GameObject leafPrefab;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.Translate(new Vector3(h, v, 0f).normalized * speed * Time.deltaTime);

        if (Input.GetKeyDown(KeyCode.Space))
        {
            Debug.Log("Sadzę liść!");
        }
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public GameObject leafPrefab;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.Translate(new Vector3(h, v, 0f).normalized * speed * Time.deltaTime);

        if (Input.GetKeyDown(KeyCode.Space))
        {
            Instantiate(leafPrefab, transform.position, Quaternion.identity);
        }
    }`),
    input: 'Strzałki, spacja = sadź',
    check(code) {
      const presses = [0.3, 1.0, 1.7], at = [];
      const keys = join(hold('RightArrow', 0.05, 2.2), taps('Space', presses, 0.15));
      const w = run(this, code, { T: 2.4, keys, ov: { speed: 4 }, each: (w2) => { w2.events.forEach(e => { if (e.k === 'spawn') at.push([e.g.pos.x, w2.host.pos.x]); }); w2.events.length = 0; } }); const b = bad(w, this); if (b) return b;
      const c = clones(w);
      if (!c.length) return no('Spacja nie tworzy liścia. Użyj Instantiate(leafPrefab, transform.position, Quaternion.identity);');
      if (c.length > 3) return no('3 wciśnięcia spacji dały ' + pl(c.length, 'liść', 'liście', 'liści') + '. Użyj GetKeyDown — GetKey działa w każdej klatce trzymania.');
      if (c.length < 3) return no('3 wciśnięcia spacji dały tylko ' + pl(c.length, 'liść', 'liście', 'liści') + '.');
      if (at.some(([lx, cx]) => Math.abs(lx - cx) > 0.3)) return no('Liście pojawiają się z dala od kapibary. Użyj jej pozycji: transform.position.');
      return ok('3 wciśnięcia = 3 liście, każdy tam, gdzie stała kapibara.');
    }
  });

  const MELON_PREFAB = { look: 'melon', size: LOOK.melon, tag: 'Melon', rb: { gravity: 0.15 }, col: { trigger: true }, update: (g, w) => { if (g.pos.y < -6) w.destroy(g, 0, {}); } };
  lesson({
    id: 'spawner', cat: 'prefaby', title: 'Spawner: melony z nieba', topics: 'InvokeRepeating, Random.Range',
    file: 'MelonSpawner',
    goal: 'Obiekt <b>Spawner</b> ma co <b>1 sekundę</b> zrzucać melona w <b>losowym miejscu</b> na szerokości ekranu (x od −7 do 7). Funkcja <code>Spawn()</code> już tworzy melona — ale nikt jej nie wywołuje, a x jest zawsze takie samo.',
    concepts: [
      ['InvokeRepeating("Nazwa", start, co_ile)', 'Unity samo wywołuje funkcję o tej nazwie: pierwszy raz po start sekundach, potem co co_ile.'],
      ['Random.Range(-7f, 7f)', 'Losowa liczba float z przedziału. Dla int górna granica jest wyłączona: Random.Range(0, 3) daje 0, 1 albo 2.'],
      ['Spawner', 'Pusty obiekt ze skryptem, który tworzy inne obiekty. Typowy wzorzec w grach.']
    ],
    examples: [
      ['Timer bez Invoke', 'float timer = 0f;\n\nvoid Update()\n{\n    timer += Time.deltaTime;\n    if (timer >= 1f)\n    {\n        timer = 0f;\n        Spawn();\n    }\n}'],
      ['Losowanie int', 'int lane = Random.Range(0, 3);   // 0, 1 albo 2'],
      ['Zatrzymanie spawnera', 'CancelInvoke("Spawn");']
    ],
    tasks: ['Losuj też odstęp: Invoke("Spawn", Random.Range(0.5f, 1.5f)) na końcu Spawn().', 'Zatrzymaj spawner po 10 melonach (CancelInvoke).', 'Co 5. melon niech będzie dwa razy większy (localScale).'],
    hints: ['W Start(): InvokeRepeating("Spawn", 1f, 1f);', 'W Spawn(): Vector3 pos = new Vector3(Random.Range(-7f, 7f), transform.position.y, 0f);'],
    scene: { view: 'meadow', tags: ['Melon'], objects: [O('Spawner', 'spawner', 0, 4.4, { script: true }), CAPY(0, -3.5, { script: false })], prefabs: { 'Melon': MELON_PREFAB }, refs: { melonPrefab: 'Melon' } },
    starter: U('MelonSpawner', `
    public GameObject melonPrefab;

    void Start()
    {
        // uruchom Spawn co 1 sekundę
    }

    void Spawn()
    {
        Vector3 pos = new Vector3(0f, transform.position.y, 0f);
        Instantiate(melonPrefab, pos, Quaternion.identity);
    }`),
    solution: U('MelonSpawner', `
    public GameObject melonPrefab;

    void Start()
    {
        InvokeRepeating("Spawn", 1f, 1f);
    }

    void Spawn()
    {
        Vector3 pos = new Vector3(Random.Range(-7f, 7f), transform.position.y, 0f);
        Instantiate(melonPrefab, pos, Quaternion.identity);
    }`),
    input: 'Bez sterowania',
    check(code) {
      const xs = [];
      const w = run(this, code, { T: 5.5, each: (w2) => { w2.events.forEach(e => { if (e.k === 'spawn') xs.push([w2.t, e.g.pos.x]); }); w2.events.length = 0; } }); const b = bad(w, this); if (b) return b;
      if (!xs.length) return no('Po 5 s nie spadł ani jeden melon. Wywołaj Spawn regularnie, np. InvokeRepeating("Spawn", 1f, 1f); w Start().');
      if (xs.length < 4 || xs.length > 6) return no('W 5.5 s pojawiło się ' + pl(xs.length, 'melon', 'melony', 'melonów') + ', a przy jednym na sekundę powinno ok. 5.');
      const spread = Math.max(...xs.map(a => a[1])) - Math.min(...xs.map(a => a[1]));
      if (spread < 2) return no('Wszystkie melony spadają w tym samym miejscu. Losuj x: Random.Range(-7f, 7f).');
      if (xs.some(a => Math.abs(a[1]) > 7.05)) return no('Melon pojawił się poza ekranem (x = ' + fmt(xs.find(a => Math.abs(a[1]) > 7.05)[1]) + '). Losuj x od −7 do 7.');
      return ok('Spawner zrzucił ' + pl(xs.length, 'melon', 'melony', 'melonów') + ' w losowych miejscach (rozrzut ' + fmt(spread) + ' j.).');
    }
  });

  const CAIMAN_PREFAB = { look: 'caiman', size: LOOK.caiman, tag: 'Enemy', col: { trigger: true }, update: (g, w, dt) => { g.data.life = (g.data.life || 0) + dt; g.pos = CS.V3(g.pos.x + Math.sin(g.data.life * 2 + g.id) * dt, g.pos.y, 0); if (g.data.life > 3) w.destroy(g, 0, {}); } };
  lesson({
    id: 'limit', cat: 'prefaby', title: 'Limit wrogów', topics: 'FindGameObjectsWithTag, .Length, return',
    file: 'EnemySpawner',
    goal: 'Spawner tworzy kajmana co pół sekundy i po chwili scena jest nimi zapchana. Nie twórz nowego, jeśli na scenie są już <b>4 kajmany</b> (tag <code>Enemy</code>). Każdy kajman znika po 3 s — wtedy spawner może dorobić następnego.',
    concepts: [
      ['GameObject.FindGameObjectsWithTag("Enemy")', 'Zwraca tablicę wszystkich aktywnych obiektów z tym tagiem.'],
      ['.Length', 'Liczba elementów tablicy.'],
      ['return', 'Kończy funkcję od razu. Dobre na wczesne wyjście: if (zaDużo) return;']
    ],
    examples: [
      ['Ilu jest wrogów?', 'int count = GameObject.FindGameObjectsWithTag("Enemy").Length;\nDebug.Log("Wrogów: " + count);'],
      ['Pierwszy obiekt z tagiem', 'GameObject player = GameObject.FindWithTag("Player");'],
      ['Wczesne wyjście', 'void Spawn()\n{\n    if (paused) return;\n    …\n}']
    ],
    tasks: ['Zrób z 4 pole public int maxEnemies i zmień je w Inspectorze.', 'Wypisz w konsoli liczbę wrogów przy każdym spawnie.', 'Wpisz zły tag "enemy" i przeczytaj błąd.'],
    hints: ['Na początku Spawn() policz wrogów i wyjdź, jeśli jest ich 4 lub więcej.', 'if (GameObject.FindGameObjectsWithTag("Enemy").Length >= maxEnemies) return;'],
    scene: { view: 'meadow', tags: ['Enemy'], objects: [O('Spawner', 'spawner', -6.5, 3.5, { script: true }), CAPY(0, -3.5, { script: false })], prefabs: { 'Kajman': CAIMAN_PREFAB }, refs: { enemyPrefab: 'Kajman' } },
    starter: U('EnemySpawner', `
    public GameObject enemyPrefab;
    public int maxEnemies = 4;

    void Start()
    {
        InvokeRepeating("Spawn", 0.5f, 0.5f);
    }

    void Spawn()
    {
        Vector3 pos = new Vector3(Random.Range(-6f, 6f), Random.Range(-3f, 3f), 0f);
        Instantiate(enemyPrefab, pos, Quaternion.identity);
    }`),
    solution: U('EnemySpawner', `
    public GameObject enemyPrefab;
    public int maxEnemies = 4;

    void Start()
    {
        InvokeRepeating("Spawn", 0.5f, 0.5f);
    }

    void Spawn()
    {
        if (GameObject.FindGameObjectsWithTag("Enemy").Length >= maxEnemies)
        {
            return;
        }
        Vector3 pos = new Vector3(Random.Range(-6f, 6f), Random.Range(-3f, 3f), 0f);
        Instantiate(enemyPrefab, pos, Quaternion.identity);
    }`),
    input: 'Bez sterowania',
    check(code) {
      let mx = 0;
      const w = run(this, code, { T: 8, ov: { maxEnemies: 4 }, each: (w2) => { mx = Math.max(mx, w2.byTag('Enemy').length); } }); const b = bad(w, this); if (b) return b;
      if (!w.stats.spawned) return no('Nie pojawił się żaden kajman — nie psuj spawnowania.');
      if (mx > 4) return no('Na scenie było naraz ' + pl(mx, 'kajman', 'kajmany', 'kajmanów') + ', a limit to 4.');
      if (w.stats.spawned <= 4) return no('Spawner zrobił tylko ' + pl(w.stats.spawned, 'kajmana', 'kajmany', 'kajmanów') + ' i przestał. Gdy któryś zniknie, ma dorobić nowego — sprawdzaj limit przy każdym Spawn().');
      return ok('Nigdy więcej niż 4 kajmany naraz, a w sumie spawner zrobił ' + pl(w.stats.spawned, 'kajmana', 'kajmany', 'kajmanów') + '.');
    }
  });

  /* =================== KOLEKCJE I PĘTLE =================== */
  lesson({
    id: 'for', cat: 'petle', title: 'Pętla for: rząd liści', topics: 'for, i++, Instantiate w pętli',
    goal: 'W <code>Start()</code> postaw <b>8 liści</b> w rzędzie na wysokości y = 0: x = −7, −5, −3, … , 7 (co 2 jednostki). Użyj pętli <code>for</code> zamiast ośmiu kopii tej samej linii.',
    concepts: [
      ['for (int i = 0; i < 8; i++)', 'Start; warunek; krok. Wnętrze wykona się dla i = 0, 1, …, 7 — czyli 8 razy.'],
      ['Pozycja z licznika', 'x = −7 + i * 2 daje −7, −5, −3… Licznik pętli zamieniasz na pozycję wzorem.'],
      ['Kolejność', 'i < 8, a nie i <= 8 — inaczej będzie 9 liści.']
    ],
    examples: [
      ['Odliczanie w dół', 'for (int i = 10; i > 0; i--)\n{\n    Debug.Log(i);\n}'],
      ['Co drugi', 'for (int i = 0; i < 10; i += 2)\n{\n    Debug.Log(i);   // 0, 2, 4, 6, 8\n}'],
      ['Siatka: pętla w pętli', 'for (int x = 0; x < 3; x++)\n{\n    for (int y = 0; y < 3; y++)\n    {\n        Instantiate(leafPrefab, new Vector3(x, y, 0f), Quaternion.identity);\n    }\n}']
    ],
    tasks: ['Zrób drugi rząd na y = 2.', 'Zrób siatkę 4 × 3 (pętla w pętli).', 'Ustaw liczbę liści jako pole public int count i licz odstęp tak, żeby zawsze mieściły się na ekranie.'],
    hints: ['for (int i = 0; i < 8; i++) { … }', 'Instantiate(leafPrefab, new Vector3(-7f + i * 2f, 0f, 0f), Quaternion.identity);'],
    scene: { view: 'meadow', tags: ['Leaf'], objects: [CAPY(0, -3.5)], prefabs: { 'Liść': LEAF_PREFAB }, refs: { leafPrefab: 'Liść' } },
    starter: U('KapibaraController', `
    public GameObject leafPrefab;

    void Start()
    {
        Instantiate(leafPrefab, new Vector3(-7f, 0f, 0f), Quaternion.identity);
    }`),
    solution: U('KapibaraController', `
    public GameObject leafPrefab;

    void Start()
    {
        for (int i = 0; i < 8; i++)
        {
            Instantiate(leafPrefab, new Vector3(-7f + i * 2f, 0f, 0f), Quaternion.identity);
        }
    }`),
    input: 'Bez sterowania',
    check(code) {
      const w = run(this, code, { T: 0.2 }); const b = bad(w, this); if (b) return b;
      const c = clones(w).map(g => g.pos).sort((a, b2) => a.x - b2.x);
      if (c.length !== 8) return no('Na scenie ' + (c.length >= 2 && c.length <= 4 ? 'są ' : 'jest ') + pl(c.length, 'liść', 'liście', 'liści') + ', a ma być 8.' + (c.length === 9 ? ' Warunek i < 8, nie i <= 8.' : ''));
      const want = [-7, -5, -3, -1, 1, 3, 5, 7];
      for (let i = 0; i < 8; i++) if (!near(c[i].x, want[i], 0.05) || !near(c[i].y, 0, 0.05)) return no('Liście stoją w x = ' + c.map(p => fmt(p.x)).join(', ') + (c.some(p => Math.abs(p.y) > 0.05) ? ' (i nie wszystkie na y = 0)' : '') + '. Mają stać w −7, −5, … 7.');
      return ok('8 liści w równym rzędzie od −7 do 7.');
    }
  });

  lesson({
    id: 'tablice', cat: 'petle', title: 'Tablica punktów: patrol', topics: 'tablica, indeks, .Length, MoveTowards',
    goal: 'Kapibara obchodzi 4 rogi łąki zapisane w tablicy <code>points</code>. Po ostatnim punkcie gra wyrzuca <b>IndexOutOfRangeException</b>. Spraw, żeby po ostatnim punkcie wracała do pierwszego i chodziła w kółko.',
    concepts: [
      ['Tablica', 'Vector3[] points = { … } to kilka wartości pod jedną nazwą. Element nr 0 to points[0].'],
      ['Indeks i .Length', 'Tablica 4-elementowa ma indeksy 0, 1, 2, 3. points[4] nie istnieje — stąd wyjątek.'],
      ['Vector3.MoveTowards', 'Przesuwa punkt w stronę celu o najwyżej podany krok i nigdy go nie przeskakuje.']
    ],
    examples: [
      ['Tablica liczb', 'int[] scores = { 5, 12, 7 };\nDebug.Log(scores[1]);        // 12\nDebug.Log(scores.Length);    // 3'],
      ['Pusta tablica o rozmiarze', 'int[] hp = new int[5];   // pięć zer'],
      ['Zawijanie resztą z dzielenia', 'index = (index + 1) % points.Length;']
    ],
    tasks: ['Dodaj piąty punkt w środku ekranu.', 'Niech kapibara czeka 1 s w każdym punkcie (timer).', 'Zrób patrol „tam i z powrotem” zamiast w kółko.'],
    hints: ['Po index++ sprawdź, czy index nie wyszedł poza tablicę: if (index >= points.Length) …', 'index++;\nif (index >= points.Length)\n{\n    index = 0;\n}'],
    scene: { view: 'meadow', objects: [CAPY(-5, 3), O('Liść', 'leaf', 5, 3), O('Kamień', 'rock', 5, -3), O('Krzak', 'bush', -5, -3)] },
    starter: U('KapibaraController', `
    public float speed = 6f;
    Vector3[] points = {
        new Vector3(-5f, 3f, 0f),
        new Vector3(5f, 3f, 0f),
        new Vector3(5f, -3f, 0f),
        new Vector3(-5f, -3f, 0f)
    };
    int index = 0;

    void Update()
    {
        transform.position = Vector3.MoveTowards(transform.position, points[index], speed * Time.deltaTime);
        if (Vector3.Distance(transform.position, points[index]) < 0.01f)
        {
            index++;
        }
    }`),
    solution: U('KapibaraController', `
    public float speed = 6f;
    Vector3[] points = {
        new Vector3(-5f, 3f, 0f),
        new Vector3(5f, 3f, 0f),
        new Vector3(5f, -3f, 0f),
        new Vector3(-5f, -3f, 0f)
    };
    int index = 0;

    void Update()
    {
        transform.position = Vector3.MoveTowards(transform.position, points[index], speed * Time.deltaTime);
        if (Vector3.Distance(transform.position, points[index]) < 0.01f)
        {
            index++;
            if (index >= points.Length)
            {
                index = 0;
            }
        }
    }`),
    input: 'Bez sterowania',
    check(code) {
      const corners = [[-5, 3], [5, 3], [5, -3], [-5, -3]], seq = [];
      const w = run(this, code, { T: 12, ov: { speed: 6 }, each: (w2) => { const p = w2.host.pos; corners.forEach(([x, y], i) => { if (Math.hypot(p.x - x, p.y - y) < 0.05 && seq[seq.length - 1] !== i) seq.push(i); }); } }); const b = bad(w, this); if (b) return b;
      const s = seq.join('');
      if (!s.includes('01230')) return no('Kapibara odwiedziła rogi w kolejności ' + (s || '(żadne)') + ' — ma iść 0→1→2→3 i wrócić do 0.');
      return ok('Patrol działa w kółko: ' + s.slice(0, 9).split('').join('→') + '…');
    }
  });

  const ITEMS = [T('Liść', 'leaf', -3, 0, 'Item'), T('Melon', 'melon', 0, 0, 'Item'), T('Moneta', 'coin', 3, 0, 'Item')];
  lesson({
    id: 'lista', cat: 'petle', title: 'Lista: plecak', topics: 'List<T>, Add, Count, foreach',
    goal: 'Zbierane przedmioty (tag <code>Item</code>) mają trafiać do listy <code>backpack</code> (ich nazwy). Po wciśnięciu <b>I</b> wypisz w konsoli: <code>Plecak (3): Liść Melon Moneta</code>.',
    concepts: [
      ['List<string>', 'Jak tablica, ale może rosnąć. Tworzysz ją: new List<string>(). Wymaga using System.Collections.Generic;'],
      ['Add / Remove / Count', 'backpack.Add("Liść") dodaje na koniec, Count to liczba elementów (tablica ma Length).'],
      ['foreach', 'foreach (string item in backpack) { … } przechodzi po każdym elemencie po kolei.']
    ],
    examples: [
      ['Lista liczb', 'List<int> scores = new List<int>();\nscores.Add(10);\nscores.Add(25);\nDebug.Log(scores.Count);   // 2'],
      ['Czy mam klucz?', 'if (backpack.Contains("Klucz"))\n{\n    Debug.Log("Otwieram drzwi");\n}'],
      ['Usuwanie', 'backpack.Remove("Melon");\nbackpack.RemoveAt(0);   // pierwszy element']
    ],
    tasks: ['Klawisz Q wyrzuca ostatni przedmiot (RemoveAt(backpack.Count - 1)).', 'Plecak mieści tylko 2 przedmioty — trzeci zostaje na ziemi.', 'Wypisz, ile razy w plecaku jest „Liść”.'],
    hints: ['Przy zbieraniu: backpack.Add(other.name);', 'string text = "Plecak (" + backpack.Count + "):";\nforeach (string item in backpack)\n{\n    text += " " + item;\n}\nDebug.Log(text);'],
    scene: { view: 'meadow', tags: ['Item'], objects: [CAPY(-6, 0)].concat(ITEMS) },
    starter: U('KapibaraController', `
    public float speed = 4f;
    List<string> backpack = new List<string>();

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.Translate(new Vector3(h, v, 0f).normalized * speed * Time.deltaTime);

        if (Input.GetKeyDown(KeyCode.I))
        {
            string text = "Plecak (" + backpack.Count + "):";
            Debug.Log(text);
        }
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Item"))
        {
            Destroy(other.gameObject);
        }
    }`, 'using UnityEngine;\nusing System.Collections.Generic;\n'),
    solution: U('KapibaraController', `
    public float speed = 4f;
    List<string> backpack = new List<string>();

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.Translate(new Vector3(h, v, 0f).normalized * speed * Time.deltaTime);

        if (Input.GetKeyDown(KeyCode.I))
        {
            string text = "Plecak (" + backpack.Count + "):";
            foreach (string item in backpack)
            {
                text += " " + item;
            }
            Debug.Log(text);
        }
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Item"))
        {
            backpack.Add(other.name);
            Destroy(other.gameObject);
        }
    }`, 'using UnityEngine;\nusing System.Collections.Generic;\n'),
    input: 'Strzałki, I = plecak',
    check(code) {
      const w = run(this, code, { T: 3.2, keys: join(hold('RightArrow', 0.05, 2.6), taps('I', [2.9], 0.1)), ov: { speed: 4 } }); const b = bad(w, this); if (b) return b;
      if (w.byTag('Item').length) return no('Kapibara nie zebrała wszystkich przedmiotów — nie psuj zbierania.');
      const lg = logs(w).filter(x => /^Plecak/.test(x));
      if (!lg.length) return no('Po wciśnięciu I w konsoli nie ma linii „Plecak …”.');
      const last = lg[lg.length - 1].trim().replace(/\s+/g, ' ');
      if (last === 'Plecak (0):') return no('Konsola pokazuje „Plecak (0):” — dodawaj nazwy do listy: backpack.Add(other.name);');
      if (last !== 'Plecak (3): Liść Melon Moneta') return no('Konsola pokazała „' + last + '”, a powinna „Plecak (3): Liść Melon Moneta”.');
      return ok('Plecak działa: „' + last + '”.');
    }
  });

  const PATROL = (g, w, dt) => { if (!g.rb) return; if (g.pos.x > 6.5 && g.rb.vel.x > 0 || g.pos.x < -6.5 && g.rb.vel.x < 0) g.rb.vel = CS.V2(-g.rb.vel.x, g.rb.vel.y); if (g.sr) g.sr.flipX = g.rb.vel.x > 0; };
  const CAIMAN = (n, x, y, vx) => O(n, 'caiman', x, y, { tag: 'Enemy', rb: { type: 'Kinematic', vel: [vx, 0] }, col: { trigger: true }, update: PATROL });
  lesson({
    id: 'foreach', cat: 'petle', title: 'foreach: zamrożenie wrogów', topics: 'foreach, tablica obiektów, GetComponent',
    goal: 'Spacja to „zamrożenie czasu”: <b>wszystkie</b> kajmany (tag <code>Enemy</code>) mają stanąć i zmienić kolor na <code>Color.cyan</code>. Teraz zamraża się tylko pierwszy.',
    concepts: [
      ['Tablica obiektów', 'FindGameObjectsWithTag zwraca GameObject[] — po niej też można chodzić pętlą.'],
      ['foreach (GameObject enemy in enemies)', 'enemy to po kolei każdy kajman. Nie musisz liczyć indeksów.'],
      ['Komponent innego obiektu', 'enemy.GetComponent<Rigidbody2D>() — to samo co u siebie, ale na innym obiekcie.']
    ],
    examples: [
      ['Najbliższy wróg', 'float best = 999f;\nforeach (GameObject e in enemies)\n{\n    float d = Vector3.Distance(transform.position, e.transform.position);\n    if (d < best) best = d;\n}'],
      ['Ilu wrogów jest blisko?', 'int close = 0;\nforeach (GameObject e in enemies)\n{\n    if (Vector3.Distance(transform.position, e.transform.position) < 3f) close++;\n}'],
      ['Ta sama pętla przez for', 'for (int i = 0; i < enemies.Length; i++)\n{\n    enemies[i].SetActive(false);\n}']
    ],
    tasks: ['Po 3 sekundach odmroź kajmany (Invoke).', 'Zamrażaj tylko kajmany bliżej niż 4 jednostki.', 'Wypisz, ilu kajmanów zamroziłeś.'],
    hints: ['GameObject[] enemies = GameObject.FindGameObjectsWithTag("Enemy");\nforeach (GameObject enemy in enemies) { … }', 'enemy.GetComponent<Rigidbody2D>().velocity = Vector2.zero;\nenemy.GetComponent<SpriteRenderer>().color = Color.cyan;'],
    scene: { view: 'meadow', tags: ['Enemy'], objects: [CAPY(0, -3.8, { col: null }), CAIMAN('Kajman', -4, 2.5, 2.5), CAIMAN('Kajman (1)', 2, 0.5, -3), CAIMAN('Kajman (2)', 5, -1.5, 2)] },
    starter: U('KapibaraController', `
    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Space))
        {
            GameObject[] enemies = GameObject.FindGameObjectsWithTag("Enemy");
            enemies[0].GetComponent<Rigidbody2D>().velocity = Vector2.zero;
            enemies[0].GetComponent<SpriteRenderer>().color = Color.cyan;
        }
    }`),
    solution: U('KapibaraController', `
    void Update()
    {
        if (Input.GetKeyDown(KeyCode.Space))
        {
            GameObject[] enemies = GameObject.FindGameObjectsWithTag("Enemy");
            foreach (GameObject enemy in enemies)
            {
                enemy.GetComponent<Rigidbody2D>().velocity = Vector2.zero;
                enemy.GetComponent<SpriteRenderer>().color = Color.cyan;
            }
        }
    }`),
    input: 'Spacja = zamróź',
    check(code) {
      const w = run(this, code, { T: 1.5, keys: taps('Space', [0.8], 0.1) }); const b = bad(w, this); if (b) return b;
      const e = w.byTag('Enemy');
      const moving = e.filter(g => g.rb && g.rb.vel.mag > 0.01);
      if (moving.length === e.length) return no('Po spacji wszystkie kajmany dalej płyną.');
      if (moving.length) return no('Zamarzł ' + (e.length - moving.length) + ' z ' + e.length + ' kajmanów. Użyj pętli foreach po całej tablicy.');
      if (e.some(g => !(g.sr.color.g > 0.9 && g.sr.color.b > 0.9 && g.sr.color.r < 0.1))) return no('Kajmany stoją, ale nie wszystkie mają kolor Color.cyan.');
      return ok('Wszystkie kajmany (' + e.length + ') zamarzły i zrobiły się niebieskie.');
    }
  });

  /* =================== KORUTYNY =================== */
  lesson({
    id: 'odliczanie', cat: 'korutyny', title: 'Odliczanie 3, 2, 1', topics: 'IEnumerator, yield return, WaitForSeconds',
    goal: 'Przed startem wyścigu wypisz <code>3</code>, <code>2</code>, <code>1</code> i <code>Start!</code> — <b>co sekundę</b>, a nie wszystko naraz. Dopiero po „Start!” kapibara może ruszyć (<code>canMove = true</code>).',
    concepts: [
      ['Korutyna', 'Funkcja typu IEnumerator, która potrafi się zatrzymać i wrócić później — bez blokowania gry.'],
      ['yield return new WaitForSeconds(1f)', 'Wstrzymuje korutynę na 1 sekundę. Reszta gry w tym czasie działa.'],
      ['StartCoroutine(Nazwa())', 'Uruchamia korutynę. Samo wywołanie Nazwa() bez StartCoroutine nic nie zrobi!']
    ],
    examples: [
      ['Najprostsza korutyna', 'IEnumerator Hello()\n{\n    Debug.Log("Za chwilę…");\n    yield return new WaitForSeconds(2f);\n    Debug.Log("Już!");\n}'],
      ['Czekanie jedną klatkę', 'yield return null;'],
      ['Start jako korutyna', 'IEnumerator Start()\n{\n    yield return new WaitForSeconds(1f);\n    Debug.Log("Sekunda po starcie");\n}']
    ],
    tasks: ['Dodaj „Gotowi?” na 1 sekundę przed 3.', 'Zrób odliczanie z pola public int from = 5.', 'Zamiast konsoli pokazuj odliczanie… w nazwie obiektu (gameObject.name) i patrz na Hierarchy.'],
    hints: ['Zmień void Countdown() na IEnumerator Countdown(), w pętli dodaj yield return new WaitForSeconds(1f);', 'W Start(): StartCoroutine(Countdown());'],
    scene: { view: 'meadow', objects: [CAPY(-6, 0), O('Flaga', 'flag', 6, 0.3)] },
    starter: U('KapibaraController', `
    public float speed = 4f;
    bool canMove = false;

    void Start()
    {
        Countdown();
    }

    void Countdown()
    {
        for (int i = 3; i > 0; i--)
        {
            Debug.Log(i);
        }
        Debug.Log("Start!");
        canMove = true;
    }

    void Update()
    {
        if (!canMove) return;
        float h = Input.GetAxisRaw("Horizontal");
        transform.Translate(new Vector3(h, 0f, 0f) * speed * Time.deltaTime);
    }`, 'using UnityEngine;\nusing System.Collections;\n'),
    solution: U('KapibaraController', `
    public float speed = 4f;
    bool canMove = false;

    void Start()
    {
        StartCoroutine(Countdown());
    }

    IEnumerator Countdown()
    {
        for (int i = 3; i > 0; i--)
        {
            Debug.Log(i);
            yield return new WaitForSeconds(1f);
        }
        Debug.Log("Start!");
        canMove = true;
    }

    void Update()
    {
        if (!canMove) return;
        float h = Input.GetAxisRaw("Horizontal");
        transform.Translate(new Vector3(h, 0f, 0f) * speed * Time.deltaTime);
    }`, 'using UnityEngine;\nusing System.Collections;\n'),
    input: 'Strzałki (po odliczaniu)',
    check(code) {
      let xAt2 = null;
      const w = run(this, code, { T: 4, keys: hold('RightArrow', 0.05, 4), ov: { speed: 4 }, each: (w2) => { if (xAt2 === null && w2.t >= 2.5) xAt2 = w2.host.pos.x; } }); const b = bad(w, this); if (b) return b;
      const want = ['3', '2', '1', 'Start!'], got = w.logs.filter(l => want.includes(l.msg));
      if (got.map(l => l.msg).join(',') !== want.join(',')) return no('Konsola ma pokazać po kolei 3, 2, 1, Start! — pokazała: ' + (got.map(l => l.msg).join(', ') || '(nic)') + '.');
      const times = got.map(l => l.t);
      if (times[3] - times[0] < 2.8) return no('Wszystkie liczby pojawiły się prawie naraz (w ' + fmt(times[3] - times[0]) + ' s). Między nimi ma minąć sekunda — yield return new WaitForSeconds(1f).');
      if (times.slice(1).some((t, i) => !near(t - times[i], 1, 0.1))) return no('Odstępy między liczbami mają wynosić 1 s, a wynoszą: ' + times.slice(1).map((t, i) => fmt(t - times[i])).join(', ') + ' s.');
      if (xAt2 > -5.9) return no('Kapibara ruszyła przed „Start!”.');
      if (w.host.pos.x < -5) return no('Po „Start!” kapibara nie może ruszyć — ustaw canMove = true po odliczaniu.');
      return ok('3… 2… 1… Start! — co sekundę, a kapibara ruszyła dopiero po starcie.');
    }
  });

  const CROSSER = O('Kajman', 'caiman', -1.5, 0, { tag: 'Enemy', col: { trigger: true }, update: (g, w, dt) => { g.data.t = (g.data.t || 0) + dt; g.pos = CS.V3(Math.sin(g.data.t * 5) * 2.2, 0, 0); g.sr.flipX = Math.cos(g.data.t * 5) > 0; } });
  lesson({
    id: 'miganie', cat: 'korutyny', title: 'Nietykalność i miganie', topics: 'korutyna, bool, sr.enabled',
    goal: 'Kajman krąży wokół kapibary i co chwilę ją trafia. Po trafieniu kapibara traci życie, a potem przez <b>1.2 s</b> ma być <b>nietykalna</b> i migać. Teraz traci życie przy każdym dotknięciu.',
    concepts: [
      ['Flaga bool', 'invulnerable = true na czas korutyny. Na początku OnTriggerEnter2D: if (invulnerable) return;'],
      ['Miganie', 'Pętla w korutynie przełącza sr.enabled co 0.1 s. Na końcu zostaw enabled = true!'],
      ['I-frames', 'Krótka nietykalność po trafieniu jest w prawie każdej grze akcji — inaczej jeden wróg zabiera wszystkie życia.']
    ],
    examples: [
      ['Pętla migania', 'for (int i = 0; i < 6; i++)\n{\n    sr.enabled = !sr.enabled;\n    yield return new WaitForSeconds(0.1f);\n}\nsr.enabled = true;'],
      ['Przezroczystość zamiast znikania', 'sr.color = new Color(1f, 1f, 1f, 0.3f);'],
      ['Zatrzymanie wszystkich korutyn', 'StopAllCoroutines();']
    ],
    tasks: ['Zmieniaj kolor na czerwony podczas nietykalności.', 'Gdy lives spadnie do 0, wypisz „Koniec gry” i wyłącz kapibarę (SetActive(false)).', 'Zrób z czasu nietykalności pole w Inspectorze.'],
    hints: ['Na początku OnTriggerEnter2D: if (invulnerable) return;', 'W Blink(): invulnerable = true; na początku i invulnerable = false; na końcu.'],
    scene: { view: 'meadow', tags: ['Enemy'], objects: [CAPY(0, 0, { col: { size: [0.9, 0.6] } }), CROSSER] },
    starter: U('KapibaraController', `
    public int lives = 10;
    bool invulnerable = false;
    SpriteRenderer sr;

    void Start()
    {
        sr = GetComponent<SpriteRenderer>();
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Enemy"))
        {
            lives--;
            Debug.Log("Au! Życia: " + lives);
            StartCoroutine(Blink());
        }
    }

    IEnumerator Blink()
    {
        for (int i = 0; i < 12; i++)
        {
            sr.enabled = !sr.enabled;
            yield return new WaitForSeconds(0.1f);
        }
        sr.enabled = true;
    }`, 'using UnityEngine;\nusing System.Collections;\n'),
    solution: U('KapibaraController', `
    public int lives = 10;
    bool invulnerable = false;
    SpriteRenderer sr;

    void Start()
    {
        sr = GetComponent<SpriteRenderer>();
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (invulnerable) return;
        if (other.CompareTag("Enemy"))
        {
            lives--;
            Debug.Log("Au! Życia: " + lives);
            StartCoroutine(Blink());
        }
    }

    IEnumerator Blink()
    {
        invulnerable = true;
        for (int i = 0; i < 12; i++)
        {
            sr.enabled = !sr.enabled;
            yield return new WaitForSeconds(0.1f);
        }
        sr.enabled = true;
        invulnerable = false;
    }`, 'using UnityEngine;\nusing System.Collections;\n'),
    input: 'Bez sterowania',
    check(code) {
      let hidden = false;
      const w = run(this, code, { T: 4, ov: { lives: 10 }, each: (w2) => { if (w2.host.sr && !w2.host.sr.enabled) hidden = true; } }); const b = bad(w, this); if (b) return b;
      const lost = 10 - w.field('lives');
      if (lost === 0) return no('Kajman trafia kapibarę, a życia się nie zmieniają.');
      if (lost > 4) return no('W 4 sekundy kapibara straciła ' + pl(lost, 'życie', 'życia', 'żyć') + '. Po trafieniu ma być nietykalna przez 1.2 s — ustaw flagę invulnerable w korutynie i sprawdzaj ją.');
      if (lost < 2) return no('W 4 sekundy kapibara straciła tylko ' + lost + ' życie — nietykalność ma się kończyć po 1.2 s (invulnerable = false na końcu Blink).');
      if (!hidden) return no('Kapibara nie miga — przełączaj sr.enabled w korutynie.');
      return ok('Kapibara straciła ' + pl(lost, 'życie', 'życia', 'żyć') + ' w 4 s zamiast siedmiu — nietykalność i miganie działają.');
    }
  });

  /* =================== UI I ZAPIS =================== */
  lesson({
    id: 'wynik', cat: 'ui', title: 'Tekst z punktami', topics: 'TMP_Text, .text, UI',
    goal: 'Na ekranie jest napis <code>WynikText</code>. Ma od początku pokazywać <code>Punkty: 0</code>, a po każdym zebranym liściu — nową liczbę, np. <code>Punkty: 3</code>. Pole <code>scoreText</code> jest już podpięte w Inspectorze.',
    concepts: [
      ['UI i Canvas', 'Napisy, przyciski i paski życia leżą na Canvasie — warstwie przyklejonej do ekranu, a nie do świata gry.'],
      ['TMP_Text', 'Komponent tekstu TextMeshPro. Zmieniasz go przez scoreText.text = "…";'],
      ['Odśwież po zmianie', 'Tekst nie zaktualizuje się sam, gdy zmieni się score. Ustaw go za każdym razem.']
    ],
    examples: [
      ['Funkcja do odświeżania', 'void UpdateUI()\n{\n    scoreText.text = "Punkty: " + score;\n}'],
      ['Interpolacja', 'scoreText.text = $"Punkty: {score} / {maxScore}";'],
      ['Kolor napisu', 'scoreText.color = Color.yellow;']
    ],
    tasks: ['Dodaj drugi napis z liczbą pozostałych liści.', 'Po zebraniu wszystkich pokaż „Wygrana!”.', 'Zmieniaj kolor napisu na żółty, gdy wynik jest większy niż 2.'],
    hints: ['W Start() i po score++ ustaw: scoreText.text = "Punkty: " + score;', 'Możesz zrobić funkcję UpdateUI() i wołać ją w obu miejscach.'],
    scene: { view: 'meadow', tags: ['Leaf'], objects: [CAPY(-6, 0)].concat(LEAVES_ROW, [UI('WynikText', 18, 14, 'New Text')]), refs: { scoreText: 'WynikText' } },
    starter: U('KapibaraController', `
    public float speed = 4f;
    public TMP_Text scoreText;
    int score = 0;

${MOVE_TOP}

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Leaf"))
        {
            score++;
            Destroy(other.gameObject);
        }
    }`, 'using UnityEngine;\nusing TMPro;\n'),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public TMP_Text scoreText;
    int score = 0;

    void Start()
    {
        UpdateUI();
    }

${MOVE_TOP}

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Leaf"))
        {
            score++;
            Destroy(other.gameObject);
            UpdateUI();
        }
    }

    void UpdateUI()
    {
        scoreText.text = "Punkty: " + score;
    }`, 'using UnityEngine;\nusing TMPro;\n'),
    input: 'Strzałki lub WASD',
    check(code) {
      let first = null;
      const w = run(this, code, { T: 3.4, keys: hold('RightArrow', 0.3, 3.3), ov: { speed: 4 }, each: (w2) => { if (first === null && w2.t > 0.1) first = w2.find('WynikText').ui.text; } }); const b = bad(w, this); if (b) return b;
      const tx = w.find('WynikText').ui.text;
      if (first !== 'Punkty: 0') return no('Na początku gry napis pokazuje „' + first + '”, a ma „Punkty: 0”. Ustaw tekst w Start().');
      if (tx !== 'Punkty: 3') return no('Po zebraniu 3 liści napis pokazuje „' + tx + '”, a ma „Punkty: 3”. Odśwież tekst po każdym score++.');
      return ok('Napis zaczyna od „Punkty: 0” i kończy na „Punkty: 3”.');
    }
  });

  lesson({
    id: 'czas-ui', cat: 'ui', title: 'Licznik czasu i pauza', topics: 'Mathf.CeilToInt, Time.timeScale',
    goal: 'Napis ma odliczać od 10: <code>Czas: 10</code>, <code>Czas: 9</code>… — <b>pełne sekundy</b>, bez ułamków. Gdy czas się skończy, pokaż <code>Koniec czasu!</code> i zatrzymaj grę (<code>Time.timeScale = 0f</code>) — kapibara nie może się już ruszyć.',
    concepts: [
      ['Mathf.CeilToInt', 'Zaokrągla w górę do int: 6.2 → 7. Dzięki temu „Czas: 1” trwa aż do zera.'],
      ['Time.timeScale', 'Mnożnik czasu. 0 = pauza (deltaTime też jest 0), 0.5 = zwolnione tempo, 1 = normalnie.'],
      ['Zdarzenie raz', 'Gdy czas ≤ 0, ustaw stan końca raz — np. sprawdzaj if (timeLeft > 0) przed odejmowaniem.']
    ],
    examples: [
      ['Zaokrąglenia', 'Mathf.CeilToInt(6.2f);    // 7\nMathf.FloorToInt(6.8f);   // 6\nMathf.RoundToInt(6.5f);   // 6 (do parzystej!)'],
      ['Format z ułamkiem', 'timerText.text = "Czas: " + timeLeft.ToString("F1");'],
      ['Pauza na klawisz P', 'if (Input.GetKeyDown(KeyCode.P))\n{\n    Time.timeScale = Time.timeScale == 0f ? 1f : 0f;\n}']
    ],
    tasks: ['Pokaż czas z jedną cyfrą po przecinku przez ostatnie 3 sekundy.', 'Dodaj pauzę na klawisz P.', 'Zmieniaj kolor napisu na czerwony przy ostatnich 3 sekundach.'],
    hints: ['timerText.text = "Czas: " + Mathf.CeilToInt(timeLeft);', 'if (timeLeft <= 0f)\n{\n    timerText.text = "Koniec czasu!";\n    Time.timeScale = 0f;\n}'],
    scene: { view: 'meadow', objects: [CAPY(-6, 0), O('Staw', 'pond', 5, 2.5), UI('TimerText', 18, 14, 'Czas')], refs: { timerText: 'TimerText' } },
    starter: U('KapibaraController', `
    public float speed = 2f;
    public TMP_Text timerText;
    float timeLeft = 10f;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        transform.Translate(new Vector3(h, 0f, 0f) * speed * Time.deltaTime);

        timeLeft -= Time.deltaTime;
        timerText.text = "Czas: " + timeLeft;
    }`, 'using UnityEngine;\nusing TMPro;\n'),
    solution: U('KapibaraController', `
    public float speed = 2f;
    public TMP_Text timerText;
    float timeLeft = 10f;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        transform.Translate(new Vector3(h, 0f, 0f) * speed * Time.deltaTime);

        if (timeLeft > 0f)
        {
            timeLeft -= Time.deltaTime;
            timerText.text = "Czas: " + Mathf.CeilToInt(timeLeft);
            if (timeLeft <= 0f)
            {
                timerText.text = "Koniec czasu!";
                Time.timeScale = 0f;
            }
        }
    }`, 'using UnityEngine;\nusing TMPro;\n'),
    input: 'Strzałki',
    check(code) {
      let at = null, xEnd = null;
      const w = run(this, code, { T: 12, keys: (t, w2) => (w2.frame > 620 ? ['RightArrow'] : []), ov: { speed: 2 }, each: (w2) => { if (at === null && w2.frame === 210) at = w2.find('TimerText').ui.text; if (xEnd === null && w2.frame === 640) xEnd = w2.host.pos.x; } }); const b = bad(w, this); if (b) return b;
      if (at !== 'Czas: 7') return no('Po 3.5 s napis pokazuje „' + at + '”, a powinien „Czas: 7” (6.5 s zaokrąglone w górę).');
      const tx = w.find('TimerText').ui.text;
      if (tx !== 'Koniec czasu!') return no('Po 10 s napis pokazuje „' + tx + '”, a ma „Koniec czasu!”.');
      if (w.timeScale !== 0) return no('Po końcu czasu gra dalej działa. Ustaw Time.timeScale = 0f;');
      if (Math.abs(w.host.pos.x - xEnd) > 0.01 || w.host.pos.x > -5.9) return no('Po końcu czasu kapibara wciąż może iść.');
      return ok('Licznik pokazuje pełne sekundy, a po 10 s gra staje: „Koniec czasu!”.');
    }
  });

  lesson({
    id: 'rekord', cat: 'ui', title: 'Rekord w PlayerPrefs', topics: 'PlayerPrefs, GetInt, SetInt, Save',
    goal: 'Zapamiętuj <b>najlepszy wynik</b> między uruchomieniami gry. Na starcie pokaż <code>Rekord: X</code> z zapisu, a gdy wynik go pobije — zapisz nowy. Słabszy wynik <b>nie może</b> nadpisać rekordu. (Zapis przetrwa nawet zamknięcie strony.)',
    concepts: [
      ['PlayerPrefs', 'Mały schowek Unity na liczby i teksty pod kluczem, np. "best". Przetrwa wyłączenie gry.'],
      ['GetInt("best", 0)', 'Czyta wartość; jeśli jej nie ma, zwraca domyślną (0).'],
      ['SetInt + Save', 'SetInt("best", best) zmienia wartość, PlayerPrefs.Save() zapisuje ją na dysk od razu.']
    ],
    examples: [
      ['Czy już coś zapisano?', 'if (PlayerPrefs.HasKey("best"))\n{\n    Debug.Log("Mam rekord: " + PlayerPrefs.GetInt("best"));\n}'],
      ['Tekst i ułamki', 'PlayerPrefs.SetString("name", "Kapi");\nPlayerPrefs.SetFloat("volume", 0.8f);'],
      ['Kasowanie zapisu', 'PlayerPrefs.DeleteKey("best");\nPlayerPrefs.DeleteAll();']
    ],
    tasks: ['Zapisuj też imię gracza (SetString) i pokazuj je przy rekordzie.', 'Dodaj klawisz R, który kasuje rekord.', 'Zapisz, ile razy gracz uruchomił grę.'],
    hints: ['W Start(): best = PlayerPrefs.GetInt("best", 0); i pokaż tekst.', 'Przy zebraniu: if (score > best) { best = score; PlayerPrefs.SetInt("best", best); PlayerPrefs.Save(); }'],
    scene: { view: 'meadow', tags: ['Leaf'], objects: [CAPY(-6, 0)].concat(LEAVES_ROW, [UI('RekordText', 18, 14, 'Rekord')]), refs: { bestText: 'RekordText' } },
    starter: U('KapibaraController', `
    public float speed = 4f;
    public TMP_Text bestText;
    int score = 0;
    int best = 0;

    void Start()
    {
        bestText.text = "Rekord: " + best;
    }

${MOVE_TOP}

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Leaf"))
        {
            score++;
            Destroy(other.gameObject);
            if (score > best)
            {
                best = score;
                bestText.text = "Rekord: " + best;
            }
        }
    }`, 'using UnityEngine;\nusing TMPro;\n'),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public TMP_Text bestText;
    int score = 0;
    int best = 0;

    void Start()
    {
        best = PlayerPrefs.GetInt("best", 0);
        bestText.text = "Rekord: " + best;
    }

${MOVE_TOP}

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Leaf"))
        {
            score++;
            Destroy(other.gameObject);
            if (score > best)
            {
                best = score;
                PlayerPrefs.SetInt("best", best);
                PlayerPrefs.Save();
                bestText.text = "Rekord: " + best;
            }
        }
    }`, 'using UnityEngine;\nusing TMPro;\n'),
    input: 'Strzałki lub WASD',
    check(code) {
      const prefs = {};
      let w = run(this, code, { T: 3.4, prefs, keys: hold('RightArrow', 0.05, 3.3), ov: { speed: 4 } }); let b = bad(w, this); if (b) return b;
      if (w.byTag('Leaf').length) return no('W pierwszej grze kapibara nie zebrała 3 liści — nie psuj ruchu i zbierania.');
      w = run(this, code, { T: 0.3, prefs }); b = bad(w, this); if (b) return b;
      const t2 = w.find('RekordText').ui.text;
      if (t2 !== 'Rekord: 3') return no('Po ponownym uruchomieniu napis pokazuje „' + t2 + '”, a powinien „Rekord: 3”. Zapisz rekord w PlayerPrefs i wczytaj go w Start().');
      w = run(this, code, { T: 1.6, prefs, keys: hold('RightArrow', 0.05, 1.2), ov: { speed: 4 } }); b = bad(w, this); if (b) return b;
      w = run(this, code, { T: 0.3, prefs }); b = bad(w, this); if (b) return b;
      const t4 = w.find('RekordText').ui.text;
      if (t4 !== 'Rekord: 3') return no('Po słabszej grze (1 liść) rekord zmienił się na „' + t4 + '”. Zapisuj tylko, gdy score > best.');
      return ok('Rekord 3 przetrwał restart gry i nie został nadpisany słabszym wynikiem.');
    }
  });

  /* =================== PROTOTYP: PLATFORMÓWKA =================== */
  const GROUND = SOLID('Ziemia', 'ground', 0, -4.5, 'Ground', { size: [16, 1] });
  const PCAPY = (x) => CAPY(x, -3.6, { rb: { gravity: 3 } });
  lesson({
    id: 'pf-skok', cat: 'plat', title: 'Skok tylko z ziemi', topics: 'OnCollisionEnter2D, isGrounded, velocity.y',
    goal: 'Kapibara skacze spacją, ale może skakać <b>w powietrzu bez końca</b>. Pozwól skakać tylko wtedy, gdy stoi na czymś z tagiem <code>Ground</code>. Potem wskocz na półkę do flagi.',
    concepts: [
      ['isGrounded', 'Flaga bool: true po wylądowaniu (OnCollisionEnter2D z ziemią), false po skoku.'],
      ['Skok przez velocity.y', 'rb.velocity = new Vector2(rb.velocity.x, jumpForce) — zachowujesz ruch w poziomie, zmieniasz tylko pionowy.'],
      ['gravityScale', 'Mnożnik grawitacji w Rigidbody2D. Większy = cięższy, „szybszy” skok jak w platformówkach.']
    ],
    examples: [
      ['Wyższy skok przy dłuższym trzymaniu', 'if (Input.GetKeyUp(KeyCode.Space) && rb.velocity.y > 0f)\n{\n    rb.velocity = new Vector2(rb.velocity.x, rb.velocity.y * 0.5f);\n}'],
      ['Podwójny skok', 'int jumpsLeft = 2;\n…\nif (Input.GetKeyDown(KeyCode.Space) && jumpsLeft > 0)\n{\n    rb.velocity = new Vector2(rb.velocity.x, jumpForce);\n    jumpsLeft--;\n}'],
      ['Skok siłą', 'rb.AddForce(Vector2.up * jumpForce, ForceMode2D.Impulse);']
    ],
    tasks: ['Dodaj podwójny skok (licznik skoków).', 'Zrób krótszy skok, gdy puścisz spację wcześnie.', 'Zmień gravityScale w Inspectorze na 1 i na 6 — co się zmienia?'],
    hints: ['W OnCollisionEnter2D: if (collision.gameObject.CompareTag("Ground")) isGrounded = true;', 'Skacz tylko, gdy isGrounded, i od razu ustaw isGrounded = false;'],
    scene: { view: 'side', tags: ['Ground'], objects: [GROUND, SOLID('Półka', 'ground', 3, -3.2, 'Ground', { size: [3, 0.4] }), T('Flaga', 'flag', 3.6, -2.45, 'Finish'), PCAPY(-5)] },
    starter: U('KapibaraController', `
    public float speed = 4f;
    public float jumpForce = 9f;
    bool isGrounded = false;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        rb.velocity = new Vector2(h * speed, rb.velocity.y);

        if (Input.GetKeyDown(KeyCode.Space))
        {
            rb.velocity = new Vector2(rb.velocity.x, jumpForce);
        }
    }

    void OnCollisionEnter2D(Collision2D collision)
    {
        // wylądowała?
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public float jumpForce = 9f;
    bool isGrounded = false;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        rb.velocity = new Vector2(h * speed, rb.velocity.y);

        if (Input.GetKeyDown(KeyCode.Space) && isGrounded)
        {
            rb.velocity = new Vector2(rb.velocity.x, jumpForce);
            isGrounded = false;
        }
    }

    void OnCollisionEnter2D(Collision2D collision)
    {
        if (collision.gameObject.CompareTag("Ground"))
        {
            isGrounded = true;
        }
    }`),
    input: 'Strzałki, spacja = skok',
    check(code) {
      let y0 = null, maxY = -99;
      const spam = (t) => (t > 0.6 && (t % 0.12) < 0.04 ? ['Space'] : []);
      let w = run(this, code, { T: 2.6, keys: spam, ov: { speed: 4, jumpForce: 9 }, each: (w2) => { if (w2.t > 0.5 && y0 === null) y0 = w2.host.pos.y; if (w2.t > 0.5) maxY = Math.max(maxY, w2.host.pos.y); } }); let b = bad(w, this); if (b) return b;
      const hgt = maxY - y0;
      if (hgt < 0.8) return no('Kapibara nie skacze (wzniosła się o ' + fmt(hgt) + ' j.). Nie psuj skoku — tylko dodaj warunek.');
      if (hgt > 2) return no('Przy szybkim klikaniu spacji kapibara wzleciała o ' + fmt(hgt) + ' j. — skacze w powietrzu. Pozwól skakać tylko, gdy isGrounded.');
      const keys = (t, w2) => { const k = []; if (w2.host.pos.x < 3.4) k.push('RightArrow'); if (w2.host.pos.x > 0.3 && w2.host.pos.x < 0.7) k.push('Space'); return k; };
      w = run(this, code, { T: 4, keys, ov: { speed: 4, jumpForce: 9 } }); b = bad(w, this); if (b) return b;
      const p = w.host.pos;
      if (!(p.x > 2 && p.y > -3.1)) return no('Kapibara nie wskoczyła na półkę (stoi w ' + fmt(p.x) + ', ' + fmt(p.y) + '). Czy po wylądowaniu znowu może skoczyć? Ustaw isGrounded = true w OnCollisionEnter2D.');
      return ok('Jeden skok naraz (najwyżej ' + fmt(hgt) + ' j.), a kapibara wskoczyła na półkę do flagi.');
    }
  });

  lesson({
    id: 'pf-checkpoint', cat: 'plat', title: 'Checkpoint po restarcie sceny', topics: 'static, SceneManager.LoadScene',
    goal: 'Kolce przeładowują scenę. Po dotknięciu flagi (tag <code>Checkpoint</code>) kapibara ma po śmierci wracać <b>do flagi</b>, a nie na początek. Zwykłe pola zerują się przy przeładowaniu — pola <code>static</code> przetrwają.',
    concepts: [
      ['SceneManager.LoadScene', 'Wczytuje scenę od nowa: wszystkie obiekty i skrypty powstają jeszcze raz (Start() też).'],
      ['static', 'Pole static należy do klasy, nie do obiektu. Przeżyje przeładowanie sceny (ale nie wyłączenie gry).'],
      ['Checkpoint', 'Zapamiętana pozycja odrodzenia. Gracz nie musi przechodzić całego poziomu od nowa.']
    ],
    examples: [
      ['Restart bieżącej sceny', 'SceneManager.LoadScene(SceneManager.GetActiveScene().name);'],
      ['Licznik śmierci przez restarty', 'static int deaths = 0;\n…\ndeaths++;\nDebug.Log("Śmierci: " + deaths);'],
      ['Ustawienie pozycji w Start', 'void Start()\n{\n    if (hasCheckpoint) transform.position = checkpointPos;\n}']
    ],
    tasks: ['Licz śmierci w polu static i wypisuj je po każdym restarcie.', 'Dodaj drugi checkpoint dalej — działa od razu?', 'Usuń static i sprawdź, co się dzieje po restarcie.'],
    hints: ['Przy fladze: hasCheckpoint = true; checkpointPos = other.transform.position;', 'W Start(): if (hasCheckpoint) transform.position = checkpointPos;'],
    scene: { view: 'side', name: 'Poziom1', tags: ['Ground', 'Checkpoint', 'Spikes'], objects: [GROUND, T('Flaga', 'flag', 0, -3.45, 'Checkpoint'), T('Kolce', 'spikes', 4, -3.8, 'Spikes'), PCAPY(-6)] },
    starter: U('KapibaraController', `
    public float speed = 4f;
    static bool hasCheckpoint = false;
    static Vector3 checkpointPos;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
        // wróć do checkpointu, jeśli jest
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        rb.velocity = new Vector2(h * speed, rb.velocity.y);
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Checkpoint"))
        {
            Debug.Log("Checkpoint!");
            // zapamiętaj go
        }
        if (other.CompareTag("Spikes"))
        {
            SceneManager.LoadScene(SceneManager.GetActiveScene().name);
        }
    }`, 'using UnityEngine;\nusing UnityEngine.SceneManagement;\n'),
    solution: U('KapibaraController', `
    public float speed = 4f;
    static bool hasCheckpoint = false;
    static Vector3 checkpointPos;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
        if (hasCheckpoint)
        {
            transform.position = checkpointPos;
        }
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        rb.velocity = new Vector2(h * speed, rb.velocity.y);
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Checkpoint"))
        {
            Debug.Log("Checkpoint!");
            hasCheckpoint = true;
            checkpointPos = other.transform.position;
        }
        if (other.CompareTag("Spikes"))
        {
            SceneManager.LoadScene(SceneManager.GetActiveScene().name);
        }
    }`, 'using UnityEngine;\nusing UnityEngine.SceneManagement;\n'),
    input: 'Strzałki',
    check(code) {
      const w0 = run(this, code, { T: 0.3 }); let b = bad(w0, this); if (b) return b;
      if (Math.abs(w0.host.pos.x + 6) > 0.2) return no('Na samym początku (bez checkpointu) kapibara ma stać na starcie (x = −6), a stoi w x = ' + fmt(w0.host.pos.x) + '.');
      const w = run(this, code, { T: 5, keys: (t, w2) => (w2.reloads === 0 ? ['RightArrow'] : []), ov: { speed: 4 } }); b = bad(w, this); if (b) return b;
      if (!w.reloads) return no('Kapibara weszła w kolce, a scena się nie przeładowała. Nie usuwaj SceneManager.LoadScene.');
      const x = w.host.pos.x;
      if (Math.abs(x + 6) < 0.3) return no('Po restarcie kapibara wróciła na start (x = −6), a powinna przy fladze (x = 0). Zapamiętaj checkpoint w polach static i ustaw pozycję w Start().');
      if (Math.abs(x) > 0.6) return no('Po restarcie kapibara stoi w x = ' + fmt(x) + ', a flaga jest w x = 0.');
      return ok('Po śmierci na kolcach kapibara odrodziła się przy fladze (x = ' + fmt(x) + ').');
    }
  });

  /* =================== PROTOTYP: BULLET HELL =================== */
  const BULLET_PREFAB = { look: 'bullet', size: LOOK.bullet, tag: 'Bullet', rb: { type: 'Kinematic' }, col: { trigger: true } };
  const BH_PLAYER = CAPY(0, -3.6, { script: false, col: { size: [0.5, 0.4] }, onTrigger: (g, o, w) => { if (o.tag === 'Bullet') { w.stats.hits = (w.stats.hits || 0) + 1; w.events.push({ k: 'hit', g }); } }, update: (g, w, dt) => { const h = w.axisRaw('Horizontal'), v = w.axisRaw('Vertical'); g.pos = CS.V3(Math.max(-7.5, Math.min(7.5, g.pos.x + h * 4 * dt)), Math.max(-4.6, Math.min(4.6, g.pos.y + v * 4 * dt)), 0); if (h) g.sr.flipX = h < 0; } });
  const BOSS = O('Boss', 'boss', 0, 1.5, { tag: 'Enemy', script: true });
  lesson({
    id: 'bh-pierscien', cat: 'bh', title: 'Pierścień pocisków', topics: 'for, Mathf.Cos/Sin, Deg2Rad, velocity',
    file: 'BossShooter',
    goal: 'Boss strzela jednym pociskiem w dół. Niech co <code>interval</code> sekund wystrzeli <b>pierścień 12 pocisków</b> równo dookoła (co 30°), każdy z prędkością <code>bulletSpeed</code>. Unikaj ich strzałkami!',
    concepts: [
      ['Kąt w pętli', 'i * 360f / count daje 0°, 30°, 60°… dla kolejnych pocisków.'],
      ['Stopnie → radiany', 'Mathf.Cos i Sin chcą radianów. Pomnóż kąt przez Mathf.Deg2Rad.'],
      ['Kierunek z kąta', 'new Vector2(Mathf.Cos(a), Mathf.Sin(a)) to wektor długości 1 pod kątem a.']
    ],
    examples: [
      ['Spirala: obracaj start', 'float offset = Time.time * 40f;\nfloat angle = (i * 360f / count + offset) * Mathf.Deg2Rad;'],
      ['Wachlarz w dół (5 pocisków)', 'for (int i = 0; i < 5; i++)\n{\n    float angle = (-120f + i * 15f) * Mathf.Deg2Rad;\n    …\n}'],
      ['Celowanie w gracza', 'Vector2 dir = (player.position - transform.position).normalized;']
    ],
    tasks: ['Zrób spiralę: przesuwaj kąt startowy co strzał.', 'Co drugi pierścień niech ma 24 pociski.', 'Dodaj wachlarz 5 pocisków celowany w gracza.'],
    hints: ['for (int i = 0; i < count; i++) { float angle = i * 360f / count * Mathf.Deg2Rad; … }', 'Vector2 dir = new Vector2(Mathf.Cos(angle), Mathf.Sin(angle));\nb.GetComponent<Rigidbody2D>().velocity = dir * bulletSpeed;'],
    scene: { view: 'arena', tags: ['Bullet', 'Enemy'], objects: [BOSS, BH_PLAYER], prefabs: { 'Pocisk': BULLET_PREFAB }, refs: { bulletPrefab: 'Pocisk' } },
    starter: U('BossShooter', `
    public GameObject bulletPrefab;
    public int count = 12;
    public float bulletSpeed = 3f;
    public float interval = 1.5f;

    void Start()
    {
        InvokeRepeating("FireRing", 0.5f, interval);
    }

    void FireRing()
    {
        GameObject b = Instantiate(bulletPrefab, transform.position, Quaternion.identity);
        b.GetComponent<Rigidbody2D>().velocity = Vector2.down * bulletSpeed;
    }`),
    solution: U('BossShooter', `
    public GameObject bulletPrefab;
    public int count = 12;
    public float bulletSpeed = 3f;
    public float interval = 1.5f;

    void Start()
    {
        InvokeRepeating("FireRing", 0.5f, interval);
    }

    void FireRing()
    {
        for (int i = 0; i < count; i++)
        {
            float angle = i * 360f / count * Mathf.Deg2Rad;
            Vector2 dir = new Vector2(Mathf.Cos(angle), Mathf.Sin(angle));
            GameObject b = Instantiate(bulletPrefab, transform.position, Quaternion.identity);
            b.GetComponent<Rigidbody2D>().velocity = dir * bulletSpeed;
        }
    }`),
    input: 'Strzałki = unik',
    check(code) {
      const w = run(this, code, { T: 0.7, ov: { count: 12, bulletSpeed: 3, interval: 1.5 } }); const b = bad(w, this); if (b) return b;
      const bs = clones(w, 'Bullet');
      if (bs.length !== 12) return no('Po pierwszym strzale ' + (bs.length >= 2 && bs.length <= 4 ? 'są ' : 'jest ') + pl(bs.length, 'pocisk', 'pociski', 'pocisków') + ', a ma być 12 (count).');
      if (bs.some(g => !near(g.rb.vel.mag, 3, 0.05))) return no('Pociski mają różne prędkości (' + bs.map(g => fmt(g.rb.vel.mag)).slice(0, 4).join(', ') + '…). Kierunek musi mieć długość 1 — Cos i Sin tego samego kąta — razy bulletSpeed.');
      const ang = bs.map(g => (Math.atan2(g.rb.vel.y, g.rb.vel.x) * 180 / Math.PI + 360) % 360).sort((a, c) => a - c);
      const gaps = ang.map((a, i) => ((i ? a - ang[i - 1] : a + 360 - ang[ang.length - 1])));
      if (gaps.some(gp => !near(gp, 30, 1))) return no('Pociski nie są rozłożone równo co 30°' + (gaps.some(gp => gp < 1) ? ' (część leci w tę samą stronę)' : '') + '. Czy zamieniasz stopnie na radiany (× Mathf.Deg2Rad)?');
      return ok('12 pocisków w równym pierścieniu co 30°, każdy z prędkością 3.');
    }
  });

  lesson({
    id: 'bh-sprzatanie', cat: 'bh', title: 'Sprzątanie pocisków', topics: 'Destroy z opóźnieniem, wydajność',
    file: 'BossShooter',
    goal: 'Pierścienie działają, ale pociski <b>nigdy nie znikają</b> — po minucie w scenie są ich setki i gra zwalnia. Spraw, żeby każdy pocisk znikał po <b>5 sekundach</b> (już daleko za ekranem). Patrz na Hierarchy podczas gry.',
    concepts: [
      ['Destroy(obiekt, czas)', 'Usuwa obiekt po podanym czasie. Idealne dla pocisków i efektów.'],
      ['Wydajność', 'Każdy obiekt kosztuje: fizyka, rysowanie, pamięć. Bullet hell bez sprzątania szybko się zatnie.'],
      ['Pooling (dla ciekawych)', 'Zaawansowane gry nie niszczą pocisków, tylko je wyłączają i używają ponownie.']
    ],
    examples: [
      ['Sprzątanie poza ekranem', 'foreach (GameObject b in GameObject.FindGameObjectsWithTag("Bullet"))\n{\n    if (b.transform.position.magnitude > 12f) Destroy(b);\n}'],
      ['Licznik obiektów', 'Debug.Log("Pocisków: " + GameObject.FindGameObjectsWithTag("Bullet").Length);'],
      ['Wyłączenie zamiast niszczenia', 'b.SetActive(false);']
    ],
    tasks: ['Wypisuj co sekundę liczbę pocisków w scenie.', 'Zamiast czasu niszcz pociski, które wyleciały poza ekran.', 'Ile pocisków jest naraz przy interval = 0.5? Policz w głowie, potem sprawdź.'],
    hints: ['Zaraz po Instantiate zapamiętaj kopię w zmiennej b i wywołaj Destroy(b, 5f);', 'GameObject b = Instantiate(…);\nDestroy(b, 5f);'],
    scene: { view: 'arena', tags: ['Bullet', 'Enemy'], objects: [BOSS, BH_PLAYER], prefabs: { 'Pocisk': BULLET_PREFAB }, refs: { bulletPrefab: 'Pocisk' } },
    starter: U('BossShooter', `
    public GameObject bulletPrefab;
    public int count = 12;
    public float bulletSpeed = 3f;
    public float interval = 1f;

    void Start()
    {
        InvokeRepeating("FireRing", 0.5f, interval);
    }

    void FireRing()
    {
        for (int i = 0; i < count; i++)
        {
            float angle = i * 360f / count * Mathf.Deg2Rad;
            Vector2 dir = new Vector2(Mathf.Cos(angle), Mathf.Sin(angle));
            GameObject b = Instantiate(bulletPrefab, transform.position, Quaternion.identity);
            b.GetComponent<Rigidbody2D>().velocity = dir * bulletSpeed;
        }
    }`),
    solution: U('BossShooter', `
    public GameObject bulletPrefab;
    public int count = 12;
    public float bulletSpeed = 3f;
    public float interval = 1f;

    void Start()
    {
        InvokeRepeating("FireRing", 0.5f, interval);
    }

    void FireRing()
    {
        for (int i = 0; i < count; i++)
        {
            float angle = i * 360f / count * Mathf.Deg2Rad;
            Vector2 dir = new Vector2(Mathf.Cos(angle), Mathf.Sin(angle));
            GameObject b = Instantiate(bulletPrefab, transform.position, Quaternion.identity);
            b.GetComponent<Rigidbody2D>().velocity = dir * bulletSpeed;
            Destroy(b, 5f);
        }
    }`),
    input: 'Strzałki = unik',
    check(code) {
      let oldest = 0, mx = 0;
      const w = run(this, code, { T: 16, fps: 30, ov: { count: 12, bulletSpeed: 3, interval: 1 }, each: (w2) => { const bs = clones(w2, 'Bullet'); mx = Math.max(mx, bs.length); bs.forEach(g => { oldest = Math.max(oldest, w2.t - g.born); }); } }); const b = bad(w, this); if (b) return b;
      if (w.stats.spawned < 100) return no('Boss przestał strzelać pierścieniami — nie psuj FireRing().');
      if (oldest > 8) return no('Niektóre pociski żyją ' + fmt(oldest) + ' s i odlatują w nieskończoność. Po 16 s było ich naraz ' + mx + '. Usuwaj je: Destroy(b, 5f);');
      if (mx > 90) return no('Naraz było ' + mx + ' pocisków — za dużo. Usuwaj je wcześniej.');
      if (oldest < 2) return no('Pociski znikają po ' + fmt(oldest) + ' s — za szybko, nawet nie dolatują do krawędzi ekranu.');
      return ok('Pociski żyją najwyżej ' + fmt(oldest) + ' s, a naraz było ich maksymalnie ' + mx + '.');
    }
  });

  /* =================== PROTOTYP: BULLET HEAVEN =================== */
  const CHASE = (g, w, dt) => { const p = w.host; if (!p || p.destroyed) return; const d = p.pos.sub(g.pos); if (d.mag > 0.6) g.pos = g.pos.add(d.norm().mul(0.7 * dt)); g.sr.flipX = d.x > 0; };
  const BAT = (n, x, y) => O(n, 'bat', x, y, { tag: 'Enemy', col: { trigger: true }, update: CHASE });
  const ORB_PREFAB = { look: 'orb', size: LOOK.orb, tag: 'Bullet', rb: { type: 'Kinematic' }, col: { trigger: true }, onTrigger: (g, o, w) => { if (o.tag === 'Enemy' && !g.data.used) { g.data.used = true; w.destroy(o, 0, {}); w.destroy(g, 0, {}); } } };
  lesson({
    id: 'bv-celowanie', cat: 'bv', title: 'Automatyczny strzał w najbliższego', topics: 'najbliższy obiekt, Vector3.Distance, null',
    goal: 'Jak w grach typu „survivors”: postać strzela sama co <code>fireRate</code> sekund — zawsze w <b>najbliższego</b> nietoperza (tag <code>Enemy</code>). Teraz celuje w pierwszego z listy, a gdy wrogów zabraknie, gra się wywraca.',
    concepts: [
      ['Szukanie minimum', 'Zapamiętaj najmniejszą dotąd odległość i obiekt. Przejdź pętlą po wszystkich i podmieniaj, gdy znajdziesz bliższy.'],
      ['null jako „brak”', 'GameObject nearest = null; — jeśli po pętli wciąż null, to nie ma wrogów. Sprawdź to przed strzałem!'],
      ['Kierunek do celu', '(cel - ja).normalized to wektor długości 1 w stronę celu.']
    ],
    examples: [
      ['Wzorzec: najbliższy obiekt', 'GameObject nearest = null;\nfloat best = Mathf.Infinity;\nforeach (GameObject e in enemies)\n{\n    float d = Vector3.Distance(transform.position, e.transform.position);\n    if (d < best)\n    {\n        best = d;\n        nearest = e;\n    }\n}'],
      ['Strzał tylko w zasięgu', 'if (nearest == null || best > range) return;'],
      ['Pocisk sam znika', 'Destroy(b, 3f);']
    ],
    tasks: ['Dodaj zasięg (range = 6) — dalej nie strzelaj.', 'Strzelaj dwoma pociskami: w najbliższego i drugiego najbliższego.', 'Przyspieszaj strzelanie co 10 zabitych wrogów (CancelInvoke + InvokeRepeating).'],
    hints: ['Zamiast enemies[0] znajdź najbliższego pętlą foreach (przykład obok).', 'Na początku Shoot(): jeśli nearest == null — return; (brak wrogów).'],
    scene: { view: 'arena', tags: ['Enemy', 'Bullet'], objects: [CAPY(0, 0, { col: { size: [0.8, 0.6] } }), BAT('Nietoperz', 6, 3.5), BAT('Nietoperz (1)', -2.2, 1.5), BAT('Nietoperz (2)', 0.5, -4.3), BAT('Nietoperz (3)', -6.5, -3), BAT('Nietoperz (4)', 6, -2.8)], prefabs: { 'Kula': ORB_PREFAB }, refs: { bulletPrefab: 'Kula' } },
    starter: U('KapibaraController', `
    public GameObject bulletPrefab;
    public float fireRate = 0.4f;
    public float bulletSpeed = 9f;

    void Start()
    {
        InvokeRepeating("Shoot", 0.3f, fireRate);
    }

    void Shoot()
    {
        GameObject[] enemies = GameObject.FindGameObjectsWithTag("Enemy");
        GameObject target = enemies[0];

        Vector3 dir = (target.transform.position - transform.position).normalized;
        GameObject b = Instantiate(bulletPrefab, transform.position, Quaternion.identity);
        b.GetComponent<Rigidbody2D>().velocity = dir * bulletSpeed;
        Destroy(b, 3f);
    }`),
    solution: U('KapibaraController', `
    public GameObject bulletPrefab;
    public float fireRate = 0.4f;
    public float bulletSpeed = 9f;

    void Start()
    {
        InvokeRepeating("Shoot", 0.3f, fireRate);
    }

    void Shoot()
    {
        GameObject[] enemies = GameObject.FindGameObjectsWithTag("Enemy");
        GameObject nearest = null;
        float best = Mathf.Infinity;
        foreach (GameObject e in enemies)
        {
            float d = Vector3.Distance(transform.position, e.transform.position);
            if (d < best)
            {
                best = d;
                nearest = e;
            }
        }
        if (nearest == null) return;

        Vector3 dir = (nearest.transform.position - transform.position).normalized;
        GameObject b = Instantiate(bulletPrefab, transform.position, Quaternion.identity);
        b.GetComponent<Rigidbody2D>().velocity = dir * bulletSpeed;
        Destroy(b, 3f);
    }`),
    input: 'Bez sterowania',
    check(code) {
      const shots = [];
      const w = run(this, code, { T: 6, ov: { fireRate: 0.4, bulletSpeed: 9 }, each: (w2) => { clones(w2, 'Bullet').forEach(g => { if (!g.data.seen && g.rb.vel.mag > 0.1) { g.data.seen = true; const en = w2.byTag('Enemy'); let best = null, bd = 1e9; en.forEach(e => { const d = Math.hypot(e.pos.x - w2.host.pos.x, e.pos.y - w2.host.pos.y); if (d < bd) { bd = d; best = e; } }); shots.push({ v: g.rb.vel, near: best && best.pos.sub(w2.host.pos) }); } }); } });
      const angErr = (s) => { const a = Math.atan2(s.v.y, s.v.x), c = Math.atan2(s.near.y, s.near.x); let d = Math.abs(a - c) * 180 / Math.PI; return Math.min(d, 360 - d); };
      const badShot = shots.find(s => s.near && angErr(s) > 12);
      if (badShot && !w.cerr) return no('Strzał poleciał ' + fmt(angErr(badShot)) + '° obok najbliższego nietoperza. Szukaj najbliższego pętlą, a nie bierz enemies[0].');
      const b = bad(w, this); if (b) return w.err && /IndexOutOfRange/.test(w.err.code) ? no(b.msg + ' Gdy nie ma już wrogów, tablica jest pusta — sprawdź to przed strzałem.', b.line) : b;
      if (!shots.length) return no('Postać nie strzela — nie psuj InvokeRepeating i Instantiate.');
      const left = w.byTag('Enemy').length;
      if (left) return no('Po 6 s ' + (left === 1 ? 'został ' : left <= 4 ? 'zostały ' : 'zostało ') + pl(left, 'nietoperz', 'nietoperze', 'nietoperzy') + ' — strzały nie trafiają.');
      return ok('Każdy strzał leciał w najbliższego, wszystkie 5 nietoperzy padło, a gra nie wywróciła się bez wrogów.');
    }
  });

  const GEM = (n, x, y) => T(n, 'gem', x, y, 'Gem');
  lesson({
    id: 'bv-magnes', cat: 'bv', title: 'Kryształy XP i magnes', topics: 'MoveTowards, zasięg, awans poziomu',
    goal: 'Kryształy XP w promieniu <code>magnetRadius</code> (3 j.) mają same lecieć do kapibary. Dalsze <b>zostają na miejscu</b>. Zbieranie i awans (co 5 XP) już działają — dopisz magnes w <code>Update()</code>.',
    concepts: [
      ['Magnes', 'Dla każdego kryształu: jeśli odległość < promień, przesuń go w stronę gracza (MoveTowards).'],
      ['Pętla co klatkę', 'Szukanie i przesuwanie w Update() — obiekty mogą pojawiać się i znikać w każdej chwili.'],
      ['Krzywa poziomów', 'xpToNext rośnie po każdym awansie — kolejne poziomy są coraz trudniejsze.']
    ],
    examples: [
      ['Przyciąganie jednego obiektu', 'gem.transform.position = Vector3.MoveTowards(\n    gem.transform.position, transform.position, magnetSpeed * Time.deltaTime);'],
      ['Przyspieszanie z bliska', 'float pull = magnetSpeed * (1f + (magnetRadius - d));'],
      ['Awans z nadwyżką XP', 'while (xp >= xpToNext)\n{\n    xp -= xpToNext;\n    level++;\n}']
    ],
    tasks: ['Zwiększaj promień magnesu o 0.5 przy każdym awansie.', 'Kryształy niech przyspieszają, gdy są bliżej.', 'Pokaż XP i poziom w Debug.Log po każdym kryształie.'],
    hints: ['foreach (GameObject gem in GameObject.FindGameObjectsWithTag("Gem")) { … }', 'if (Vector3.Distance(gem.transform.position, transform.position) < magnetRadius) gem.transform.position = Vector3.MoveTowards(…);'],
    scene: { view: 'arena', tags: ['Gem'], objects: [CAPY(0, 0, { col: { size: [0.8, 0.6] } }), GEM('XP', 1.5, 0.5), GEM('XP (1)', -2, 1), GEM('XP (2)', 0.5, -2.4), GEM('XP (3)', -1.2, -1.8), GEM('XP (4)', 2.2, -1.5), GEM('XP (5)', 0.3, 2.6), GEM('XP (6)', 5.5, 2.5), GEM('XP (7)', -5.5, -3)] },
    starter: U('KapibaraController', `
    public float magnetRadius = 3f;
    public float magnetSpeed = 5f;
    public int xp = 0;
    public int level = 1;
    public int xpToNext = 5;

    void Update()
    {
        GameObject[] gems = GameObject.FindGameObjectsWithTag("Gem");
        // przyciągaj kryształy, które są bliżej niż magnetRadius
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Gem"))
        {
            xp++;
            Destroy(other.gameObject);
            if (xp >= xpToNext)
            {
                xp -= xpToNext;
                level++;
                xpToNext += 5;
                Debug.Log("Poziom " + level + "!");
            }
        }
    }`),
    solution: U('KapibaraController', `
    public float magnetRadius = 3f;
    public float magnetSpeed = 5f;
    public int xp = 0;
    public int level = 1;
    public int xpToNext = 5;

    void Update()
    {
        GameObject[] gems = GameObject.FindGameObjectsWithTag("Gem");
        foreach (GameObject gem in gems)
        {
            float d = Vector3.Distance(gem.transform.position, transform.position);
            if (d < magnetRadius)
            {
                gem.transform.position = Vector3.MoveTowards(gem.transform.position, transform.position, magnetSpeed * Time.deltaTime);
            }
        }
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Gem"))
        {
            xp++;
            Destroy(other.gameObject);
            if (xp >= xpToNext)
            {
                xp -= xpToNext;
                level++;
                xpToNext += 5;
                Debug.Log("Poziom " + level + "!");
            }
        }
    }`),
    input: 'Bez sterowania',
    check(code) {
      const w = run(this, code, { T: 3, ov: { magnetRadius: 3, magnetSpeed: 5 } }); const b = bad(w, this); if (b) return b;
      const far = ['XP (6)', 'XP (7)'].map(n => w.find(n));
      if (far.some(g => !g)) return no('Magnes przyciągnął też kryształy spoza promienia 3 j. Sprawdzaj odległość: if (d < magnetRadius).');
      if (Math.abs(far[0].pos.x - 5.5) > 0.01 || Math.abs(far[1].pos.x + 5.5) > 0.01) return no('Dalekie kryształy (poza promieniem) się przesunęły — mają zostać na miejscu.');
      const nearLeft = w.byTag('Gem').length - 2;
      if (nearLeft > 0) return no('Po 3 s w zasięgu magnesu ' + (nearLeft === 1 ? 'został ' : nearLeft <= 4 ? 'zostały ' : 'zostało ') + pl(nearLeft, 'kryształ', 'kryształy', 'kryształów') + '. Przesuwaj je do kapibary: Vector3.MoveTowards.');
      if (w.field('level') !== 2 || w.field('xp') !== 1) return no('Po 6 kryształach powinien być poziom 2 i 1 XP, a jest poziom ' + w.field('level') + ' i ' + w.field('xp') + ' XP.');
      return ok('Magnes zebrał 6 bliskich kryształów (poziom 2!), a 2 dalekie zostały na miejscu.');
    }
  });

  /* =================== PROTOTYP: DUNGEON CRAWLER =================== */
  const WALLS = [[0, 0], [0, 1], [0, -1], [-2, 2], [-1, 2], [1, 2], [2, -2], [3, 1]].map(([x, y], i) => O('Ściana' + (i ? ' (' + i + ')' : ''), 'wall', x, y, { tag: 'Wall' }));
  lesson({
    id: 'dc-siatka', cat: 'dc', title: 'Ruch po kratkach', topics: 'GetKeyDown, siatka, funkcja bool',
    goal: 'W lochu postać chodzi <b>po kratkach</b>: jedno wciśnięcie strzałki = dokładnie 1 pole. Teraz po przytrzymaniu przelatuje kilka pól i <b>wchodzi w ściany</b> (tag <code>Wall</code>). Funkcja <code>IsWall(pozycja)</code> jest gotowa — użyj jej.',
    concepts: [
      ['Ruch dyskretny', 'Pozycja zmienia się skokami o 1 — zawsze stoi dokładnie na środku pola.'],
      ['GetKeyDown', 'Jedno wciśnięcie = jeden krok, nawet jeśli trzymasz klawisz długo.'],
      ['Sprawdź, zanim ruszysz', 'Policz pole docelowe (target), zapytaj IsWall(target) i ruszaj tylko, gdy jest wolne.']
    ],
    examples: [
      ['Funkcja zwracająca bool', 'bool IsInside(Vector3 p)\n{\n    return p.x > -8f && p.x < 8f;\n}'],
      ['Licznik kroków (gra turowa)', 'steps++;\nDebug.Log("Krok " + steps);'],
      ['Płynne przejście na pole (dla ciekawych)', 'transform.position = Vector3.MoveTowards(transform.position, target, 8f * Time.deltaTime);']
    ],
    tasks: ['Licz kroki i wypisuj je w konsoli.', 'Dodaj WASD jako drugie sterowanie.', 'Niech ruch na pole trwa 0.1 s (MoveTowards do target), a nowy krok dopiero po dojściu.'],
    hints: ['Zamień Input.GetKey na Input.GetKeyDown.', 'Vector3 target = transform.position + dir;\nif (!IsWall(target))\n{\n    transform.position = target;\n}'],
    scene: { view: 'dungeon', tags: ['Wall'], objects: WALLS.concat([O('Kapibara', 'knight', -3, 0, { tag: 'Player', col: { size: [0.8, 0.8] }, script: true }), O('Skrzynia', 'key', 4, 0)]) },
    starter: U('KapibaraController', `
    void Update()
    {
        Vector3 dir = Vector3.zero;
        if (Input.GetKey(KeyCode.RightArrow)) dir = Vector3.right;
        if (Input.GetKey(KeyCode.LeftArrow)) dir = Vector3.left;
        if (Input.GetKey(KeyCode.UpArrow)) dir = Vector3.up;
        if (Input.GetKey(KeyCode.DownArrow)) dir = Vector3.down;

        if (dir != Vector3.zero)
        {
            Vector3 target = transform.position + dir;
            transform.position = target;
        }
    }

    bool IsWall(Vector3 p)
    {
        foreach (GameObject w in GameObject.FindGameObjectsWithTag("Wall"))
        {
            if (Vector3.Distance(w.transform.position, p) < 0.1f) return true;
        }
        return false;
    }`),
    solution: U('KapibaraController', `
    void Update()
    {
        Vector3 dir = Vector3.zero;
        if (Input.GetKeyDown(KeyCode.RightArrow)) dir = Vector3.right;
        if (Input.GetKeyDown(KeyCode.LeftArrow)) dir = Vector3.left;
        if (Input.GetKeyDown(KeyCode.UpArrow)) dir = Vector3.up;
        if (Input.GetKeyDown(KeyCode.DownArrow)) dir = Vector3.down;

        if (dir != Vector3.zero)
        {
            Vector3 target = transform.position + dir;
            if (!IsWall(target))
            {
                transform.position = target;
            }
        }
    }

    bool IsWall(Vector3 p)
    {
        foreach (GameObject w in GameObject.FindGameObjectsWithTag("Wall"))
        {
            if (Vector3.Distance(w.transform.position, p) < 0.1f) return true;
        }
        return false;
    }`),
    input: 'Strzałki = krok',
    check(code) {
      let w = run(this, code, { T: 1, keys: hold('UpArrow', 0.1, 0.5) }); let b = bad(w, this); if (b) return b;
      if (!near(w.host.pos.y, 1, 0.01) || !near(w.host.pos.x, -3, 0.01)) return no('Przytrzymanie strzałki w górę przez 0.4 s przesunęło postać do (' + fmt(w.host.pos.x) + ', ' + fmt(w.host.pos.y) + '), a ma być dokładnie 1 pole: (−3, 1). Użyj GetKeyDown.');
      w = run(this, code, { T: 2.4, keys: taps('RightArrow', [0.2, 0.6, 1.0, 1.4, 1.8], 0.12) }); b = bad(w, this); if (b) return b;
      if (w.host.pos.x > -0.99) return no('Postać weszła w ścianę w x = 0 (stoi w x = ' + fmt(w.host.pos.x) + '). Ruszaj tylko, gdy !IsWall(target).');
      if (!near(w.host.pos.x, -1, 0.01)) return no('Po 5 krokach w prawo postać stoi w x = ' + fmt(w.host.pos.x) + ', a powinna dojść do ściany i stanąć w x = −1.');
      return ok('Jedno wciśnięcie = jedno pole, a ściany zatrzymują postać.');
    }
  });

  const DOOR_WALLS = [-4, -3, -2, -1, 1, 2, 3, 4].map((y, i) => SOLID('Mur' + (i ? ' (' + i + ')' : ''), 'wall', 2, y, 'Wall'));
  lesson({
    id: 'dc-klucz', cat: 'dc', title: 'Klucz i drzwi', topics: 'bool, OnCollisionEnter2D, warunek',
    goal: 'Drzwi (tag <code>Door</code>) otwierają się <b>tylko z kluczem</b>. Bez klucza wypisz <code>Zamknięte. Potrzebny klucz.</code> i nie otwieraj. Z kluczem — usuń drzwi. Teraz drzwi otwierają się zawsze.',
    concepts: [
      ['Ekwipunek jako bool', 'bool hasKey = false; — najprostszy ekwipunek: masz albo nie masz.'],
      ['Klucz = wyzwalacz', 'Klucz zbierasz przez OnTriggerEnter2D, a w drzwi uderzasz — OnCollisionEnter2D.'],
      ['Warunek w zdarzeniu', 'Jedno zdarzenie (uderzenie w drzwi), dwa wyniki: if (hasKey) … else …']
    ],
    examples: [
      ['Kilka kluczy (licznik)', 'int keys = 0;\n…\nif (keys > 0)\n{\n    keys--;\n    Destroy(collision.gameObject);\n}'],
      ['Klucz z kolorem (string)', 'string keyColor = "";\n…\nif (keyColor == "czerwony") { … }'],
      ['Komunikat tylko raz', 'if (!warned)\n{\n    Debug.Log("Zamknięte");\n    warned = true;\n}']
    ],
    tasks: ['Dodaj drugie drzwi i dwa klucze (licznik int).', 'Pokazuj „Mam klucz!” w konsoli po podniesieniu.', 'Klucz niech znika z ręki po otwarciu drzwi (hasKey = false).'],
    hints: ['W OnCollisionEnter2D sprawdź hasKey, zanim zniszczysz drzwi.', 'if (hasKey)\n{\n    Destroy(collision.gameObject);\n}\nelse\n{\n    Debug.Log("Zamknięte. Potrzebny klucz.");\n}'],
    scene: { view: 'dungeon', tags: ['Wall', 'Door', 'Key'], objects: DOOR_WALLS.concat([SOLID('Drzwi', 'door', 2, 0, 'Door'), T('Klucz', 'key', -2, 3, 'Key'), T('Wyjście', 'flag', 5, 0, 'Finish'), O('Kapibara', 'knight', -5, 0, { tag: 'Player', rb: { gravity: 0 }, col: { size: [0.8, 0.8] }, script: true })]) },
    starter: U('KapibaraController', `
    public float speed = 4f;
    bool hasKey = false;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        rb.velocity = new Vector2(h, v).normalized * speed;
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Key"))
        {
            hasKey = true;
            Destroy(other.gameObject);
        }
    }

    void OnCollisionEnter2D(Collision2D collision)
    {
        if (collision.gameObject.CompareTag("Door"))
        {
            Destroy(collision.gameObject);
        }
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    bool hasKey = false;
    Rigidbody2D rb;

    void Start()
    {
        rb = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        rb.velocity = new Vector2(h, v).normalized * speed;
    }

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Key"))
        {
            hasKey = true;
            Destroy(other.gameObject);
        }
    }

    void OnCollisionEnter2D(Collision2D collision)
    {
        if (collision.gameObject.CompareTag("Door"))
        {
            if (hasKey)
            {
                Destroy(collision.gameObject);
            }
            else
            {
                Debug.Log("Zamknięte. Potrzebny klucz.");
            }
        }
    }`),
    input: 'Strzałki lub WASD',
    check(code) {
      let doorGoneEarly = false;
      const keys = (t, w2) => {
        if (t < 1.6) return toward(w2, 3, 0);
        if (!w2.find('Klucz') || w2.find('Klucz').destroyed) { if (w2.host.pos.y > 0.1 || w2.host.pos.y < -0.1) return toward(w2, 0, 0); return toward(w2, 6, 0); }
        return toward(w2, -2, 3);
      };
      const w = run(this, code, { T: 7, keys, ov: { speed: 4 }, each: (w2) => { if (w2.t < 1.6 && !w2.find('Drzwi')) doorGoneEarly = true; } }); const b = bad(w, this); if (b) return b;
      if (doorGoneEarly) return no('Drzwi otworzyły się bez klucza! Sprawdź hasKey, zanim je zniszczysz.');
      if (!logs(w).some(x => /Zamknięte/.test(x))) return no('Gdy kapibara uderza w drzwi bez klucza, w konsoli ma się pojawić „Zamknięte. Potrzebny klucz.”');
      if (w.find('Drzwi')) return no('Kapibara ma klucz i uderzyła w drzwi, ale drzwi zostały. Z kluczem: Destroy(collision.gameObject);');
      if (w.host.pos.x < 4) return no('Drzwi zniknęły, ale kapibara nie doszła do wyjścia.');
      return ok('Bez klucza: „Zamknięte”. Z kluczem drzwi zniknęły i kapibara doszła do wyjścia.');
    }
  });

  /* =================== PROTOTYP: SOULSLIKE 3D =================== */
  const KNIGHT3 = (x, z) => O3('Rycerz', 'knight', x, z, { tag: 'Player', col: { size: [0.9, 0.6] }, script: true });
  const SL_SCENE = (extra) => ({ view: 'persp', mode3d: true, objects: [KNIGHT3(-4, -2), O3('Ognisko', 'fire', 3, 2, { tag: 'Respawn' }), O3('Kamień', 'rock', -1, 3.5), O3('Kamień (1)', 'rock', 5, -2.5), O3('Krzak', 'bush', -6, 1)].concat(extra || []) });
  lesson({
    id: 'sl-stamina', cat: 'sl', title: 'Ruch w 3D i stamina', topics: 'Vector3 (x, z), Mathf.Min, zasób',
    goal: 'To scena 3D widziana z ukosa: podłoga to płaszczyzna <b>X–Z</b>, a <b>Y to góra</b>. Rycerz-kapibara ma chodzić po podłodze (strzałka w górę = w głąb, czyli +Z), a nie odlatywać w niebo. Stamina ma się odnawiać, ale <b>nigdy nie przekraczać</b> <code>maxStamina</code>.',
    concepts: [
      ['Osie w 3D', 'X — w bok, Y — w górę, Z — w głąb. Ruch po ziemi to new Vector3(h, 0f, v).'],
      ['Stamina', 'Zasób, który unik zużywa, a czas odnawia. Serce walki w grach soulslike.'],
      ['Mathf.Min(a, b)', 'Mniejsza z dwóch liczb. Mathf.Min(max, x) „przycina” x od góry.']
    ],
    examples: [
      ['Przycinanie z obu stron', 'stamina = Mathf.Clamp(stamina, 0f, maxStamina);'],
      ['Wolniejszy ruch przy zmęczeniu', 'float s = stamina < 20f ? speed * 0.5f : speed;'],
      ['Odnowienie dopiero po chwili', 'if (Time.time - lastDodge > 1f)\n{\n    stamina += regen * Time.deltaTime;\n}']
    ],
    tasks: ['Bieg na Shift zużywa 15 staminy na sekundę.', 'Odnawiaj staminę dopiero 1 s po ostatnim uniku.', 'Wypisz „Brak sił!”, gdy unik się nie udał.'],
    hints: ['Ruch: new Vector3(h, 0f, v) — zamień miejscami v i 0f.', 'stamina = Mathf.Min(maxStamina, stamina + regen * Time.deltaTime);'],
    scene: SL_SCENE(),
    starter: U('KapibaraController', `
    public float speed = 4f;
    public float maxStamina = 100f;
    public float stamina = 100f;
    public float regen = 20f;
    public float dodgeCost = 25f;
    float dodgeTime = 0f;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        Vector3 move = new Vector3(h, v, 0f).normalized;

        if (Input.GetKeyDown(KeyCode.Space) && stamina >= dodgeCost)
        {
            stamina -= dodgeCost;
            dodgeTime = 0.25f;
        }

        float s = speed;
        if (dodgeTime > 0f)
        {
            s = speed * 3f;
            dodgeTime -= Time.deltaTime;
        }
        transform.position += move * s * Time.deltaTime;

        stamina = stamina + regen * Time.deltaTime;
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public float maxStamina = 100f;
    public float stamina = 100f;
    public float regen = 20f;
    public float dodgeCost = 25f;
    float dodgeTime = 0f;

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        Vector3 move = new Vector3(h, 0f, v).normalized;

        if (Input.GetKeyDown(KeyCode.Space) && stamina >= dodgeCost)
        {
            stamina -= dodgeCost;
            dodgeTime = 0.25f;
        }

        float s = speed;
        if (dodgeTime > 0f)
        {
            s = speed * 3f;
            dodgeTime -= Time.deltaTime;
        }
        transform.position += move * s * Time.deltaTime;

        stamina = Mathf.Min(maxStamina, stamina + regen * Time.deltaTime);
    }`),
    input: 'Strzałki, spacja = unik',
    check(code) {
      let mxSt = 0, minSt = 999;
      let w = run(this, code, { T: 1.1, keys: hold('UpArrow', 0.05, 1.05), ov: { speed: 4 }, each: (w2) => { mxSt = Math.max(mxSt, w2.field('stamina')); } }); let b = bad(w, this); if (b) return b;
      const p = w.host.pos;
      if (Math.abs(p.y) > 0.01) return no('Strzałka w górę podniosła rycerza na wysokość y = ' + fmt(p.y) + ' — odleciał w niebo! Po ziemi ruszasz się w X i Z: new Vector3(h, 0f, v).');
      if (!near(p.z + 2, 4, 0.3)) return no('Strzałka w górę ma przesuwać rycerza w głąb (+Z) o ok. 4 j. na sekundę, a przesunęła o ' + fmt(p.z + 2) + '.');
      if (mxSt > 100.01) return no('Stamina urosła do ' + fmt(mxSt) + ', a maksimum to 100. Przytnij ją: Mathf.Min(maxStamina, …).');
      mxSt = 0;
      w = run(this, code, { T: 3, keys: taps('Space', [0.2, 0.35, 0.5, 0.65, 0.8, 0.95], 0.06), ov: { speed: 4, dodgeCost: 25 }, each: (w2) => { const s = w2.field('stamina'); mxSt = Math.max(mxSt, s); minSt = Math.min(minSt, s); } }); b = bad(w, this); if (b) return b;
      if (minSt < 0) return no('Stamina spadła poniżej zera (' + fmt(minSt) + ').');
      if (minSt > 40) return no('Uniki nie zużywają staminy.');
      if (mxSt > 100.01) return no('Stamina urosła do ' + fmt(mxSt) + ' — powyżej 100. Użyj Mathf.Min.');
      return ok('Rycerz chodzi po podłodze X–Z, a stamina mieści się między 0 a 100.');
    }
  });

  lesson({
    id: 'sl-ognisko', cat: 'sl', title: 'Ognisko i zapis gry', topics: 'PlayerPrefs.SetFloat, HasKey, checkpoint',
    goal: 'Przy ognisku (bliżej niż 1.5 j.) klawisz <b>E</b> ma zapisać grę: pozycję ogniska w <code>PlayerPrefs</code>. Po ponownym uruchomieniu (nawet po zamknięciu strony!) rycerz ma się pojawić <b>przy ognisku</b>. Bez zapisu — na zwykłym starcie.',
    concepts: [
      ['Zapis pozycji', 'PlayerPrefs nie zapisze Vector3 — zapisz osobno x i z: SetFloat("bonfireX", …).'],
      ['HasKey', 'Przy pierwszym uruchomieniu zapisu nie ma. Bez sprawdzenia GetFloat dałby 0 i rycerz pojawiłby się w (0, 0, 0).'],
      ['Ognisko jako checkpoint', 'Jak w Dark Souls: odpoczynek zapisuje miejsce odrodzenia.']
    ],
    examples: [
      ['Zapis i odczyt liczby', 'PlayerPrefs.SetFloat("hp", hp);\nhp = PlayerPrefs.GetFloat("hp", 100f);'],
      ['Odległość do ogniska', 'float d = Vector3.Distance(transform.position, bonfire.position);'],
      ['Zapis od razu na dysk', 'PlayerPrefs.Save();']
    ],
    tasks: ['Zapisuj też liczbę odpoczynków.', 'Pokaż w konsoli „Wczytano zapis” przy starcie z zapisu.', 'Dodaj klawisz R, który kasuje zapis (DeleteKey).'],
    hints: ['Przy E: PlayerPrefs.SetFloat("bonfireX", bonfire.position.x); PlayerPrefs.SetFloat("bonfireZ", bonfire.position.z); PlayerPrefs.Save();', 'W Start(): if (PlayerPrefs.HasKey("bonfireX")) transform.position = new Vector3(PlayerPrefs.GetFloat("bonfireX"), 0f, PlayerPrefs.GetFloat("bonfireZ"));'],
    scene: Object.assign(SL_SCENE(), { refs: { bonfire: 'Ognisko' } }),
    starter: U('KapibaraController', `
    public float speed = 4f;
    public Transform bonfire;
    public float restDistance = 1.5f;

    void Start()
    {
        // wczytaj zapis, jeśli istnieje
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.position += new Vector3(h, 0f, v).normalized * speed * Time.deltaTime;

        float d = Vector3.Distance(transform.position, bonfire.position);
        if (Input.GetKeyDown(KeyCode.E) && d < restDistance)
        {
            Debug.Log("Odpoczywasz przy ognisku.");
            // zapisz grę
        }
    }`),
    solution: U('KapibaraController', `
    public float speed = 4f;
    public Transform bonfire;
    public float restDistance = 1.5f;

    void Start()
    {
        if (PlayerPrefs.HasKey("bonfireX"))
        {
            transform.position = new Vector3(PlayerPrefs.GetFloat("bonfireX"), 0f, PlayerPrefs.GetFloat("bonfireZ"));
        }
    }

    void Update()
    {
        float h = Input.GetAxisRaw("Horizontal");
        float v = Input.GetAxisRaw("Vertical");
        transform.position += new Vector3(h, 0f, v).normalized * speed * Time.deltaTime;

        float d = Vector3.Distance(transform.position, bonfire.position);
        if (Input.GetKeyDown(KeyCode.E) && d < restDistance)
        {
            Debug.Log("Odpoczywasz przy ognisku. Gra zapisana.");
            PlayerPrefs.SetFloat("bonfireX", bonfire.position.x);
            PlayerPrefs.SetFloat("bonfireZ", bonfire.position.z);
            PlayerPrefs.Save();
        }
    }`),
    input: 'Strzałki, E = odpocznij',
    check(code) {
      let prefs = {};
      let w = run(this, code, { T: 0.6, prefs, keys: taps('E', [0.2], 0.1) }); let b = bad(w, this); if (b) return b;
      if (Object.keys(prefs).length) return no('Gra zapisała się, chociaż rycerz był daleko od ogniska. Zapisuj tylko, gdy d < restDistance.');
      if (!near(w.host.pos.x, -4, 0.05) || !near(w.host.pos.z, -2, 0.05)) return no('Bez zapisu rycerz ma zaczynać na zwykłym starcie (−4, 0, −2), a stoi w (' + fmt(w.host.pos.x) + ', ' + fmt(w.host.pos.y) + ', ' + fmt(w.host.pos.z) + '). Sprawdź PlayerPrefs.HasKey.');
      prefs = {};
      let arrived = null;
      const keys = (t, w2) => { const d = Math.hypot(w2.host.pos.x - 3, w2.host.pos.z - 2); if (d > 0.9) return toward(w2, 3, 2, 0.2); if (arrived === null) arrived = t; return t - arrived > 0.2 && t - arrived < 0.3 ? ['E'] : []; };
      w = run(this, code, { T: 4, prefs, keys, ov: { speed: 4, restDistance: 1.5 } }); b = bad(w, this); if (b) return b;
      if (!Object.keys(prefs).length) return no('Rycerz odpoczął przy ognisku (E), ale nic nie trafiło do PlayerPrefs.');
      w = run(this, code, { T: 0.3, prefs }); b = bad(w, this); if (b) return b;
      const p = w.host.pos;
      if (Math.hypot(p.x - 3, p.z - 2) > 1) return no('Po ponownym uruchomieniu rycerz stoi w (' + fmt(p.x) + ', ' + fmt(p.z) + ') zamiast przy ognisku (3, 2). Wczytaj zapis w Start().');
      return ok('Zapis przy ognisku działa: po restarcie rycerz pojawia się w (' + fmt(p.x) + ', 0, ' + fmt(p.z) + ').');
    }
  });

  // Jeśli test nie przeszedł, a kompilator ma ostrzeżenie, dopisz je — to zwykle przyczyna.
  L.forEach(l => { const orig = l.check; l.check = function (code, ctx) {
    USER_OV = ctx && ctx.ov && Object.keys(ctx.ov).length ? ctx.ov : null;
    let r; try { r = orig.call(this, code, ctx); } finally { USER_OV = null; }
    if (r && !r.ok) { let cw = []; try { cw = CS.compile(code, { fileName: fileOf(l) }).warns || []; } catch (e) {}
      if (cw.length && !r.msg.includes(cw[0].msg)) { r.msg += ' Ostrzeżenie (linia ' + cw[0].line + '): ' + cw[0].msg; if (!r.line) r.line = cw[0].line; } }
    return r; }; });

  const api = { lessons: L, CATS, LOOK, run, errText, fileOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KPU = api;
})(typeof window !== 'undefined' ? window : globalThis);
