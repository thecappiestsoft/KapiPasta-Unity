/* KapiPasta - Unity: interpreter podzbioru C# i mały „Unity” do nauki.
   Kompilacja = parser + sprawdzanie typów (błędy jak w Unity: CS1002, CS0266…, po polsku).
   Uruchomienie = świat 2D w jednostkach Unity (oś Y w górę, środek ekranu = 0,0),
   Start/Update/FixedUpdate, wyzwalacze i kolizje, prefaby, korutyny, PlayerPrefs, SceneManager. */
(function (root) {
  'use strict';
  const W = 640, H = 400, PPU = 40, FIXED = 0.02;

  class CSErr extends Error {
    constructor(msg, line, code, kind) { super(msg); this.line = line || 0; this.code = code || ''; this.kind = kind || 'compile'; }
  }
  const cErr = (msg, line, code) => new CSErr(msg, line, code, 'compile');
  const rErr = (name, msg, line) => { const e = new CSErr(msg, line, name, 'runtime'); return e; };

  /* ======================= LEKSER ======================= */
  const OPS = ['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '=>', '??', '<', '>', '+', '-', '*', '/', '%', '=', '!', '?', ':', '.', ',', ';', '(', ')', '{', '}', '[', ']', '&', '|'];
  const ID0 = /[\p{L}_]/u, IDC = /[\p{L}\p{N}_]/u;
  function lex(src) {
    const T = []; let i = 0, line = 1; const n = src.length;
    while (i < n) {
      const ch = src[i];
      if (ch === '\n') { line++; i++; continue; }
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v' || ch === ' ') { i++; continue; }
      if (ch === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (ch === '/' && src[i + 1] === '*') {
        const e = src.indexOf('*/', i + 2);
        if (e < 0) throw cErr('Komentarz /* nie jest zamknięty — brakuje */.', line, 'CS1035');
        for (let k = i; k < e; k++) if (src[k] === '\n') line++;
        i = e + 2; continue;
      }
      if (ID0.test(ch)) {
        let j = i + 1; while (j < n && IDC.test(src[j])) j++;
        const w = src.slice(i, j);
        if ((w === '$' || w === '@') && src[j] === '"') { i = j; continue; }
        T.push({ t: 'id', v: w, line }); i = j; continue;
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        let j = i; while (j < n && /[0-9_]/.test(src[j])) j++;
        let ty = 'int';
        if (src[j] === '.' && /[0-9]/.test(src[j + 1] || '')) { ty = 'double'; j++; while (j < n && /[0-9_]/.test(src[j])) j++; }
        if (/[eE]/.test(src[j] || '') && /[-+0-9]/.test(src[j + 1] || '')) { ty = 'double'; j += 2; while (j < n && /[0-9]/.test(src[j])) j++; }
        const raw = src.slice(i, j).replace(/_/g, '');
        const sf = src[j] || '';
        if (sf === 'f' || sf === 'F') { ty = 'float'; j++; }
        else if (sf === 'd' || sf === 'D') { ty = 'double'; j++; }
        else if (sf === 'm' || sf === 'M') { ty = 'double'; j++; }
        if (IDC.test(src[j] || '')) throw cErr('Nieprawidłowa liczba „' + src.slice(i, j + 1) + '”. Liczba z przecinkiem to np. 2.5f (kropka, nie przecinek).', line, 'CS1525');
        T.push({ t: 'num', v: Number(raw), ty, raw: src.slice(i, j), line }); i = j; continue;
      }
      if (ch === '$' && src[i + 1] === '"') { const r = readStr(src, i + 2, line); T.push({ t: 'istr', v: r.s, line }); i = r.end; continue; }
      if (ch === '@' && src[i + 1] === '"') { const r = readStr(src, i + 2, line, true); T.push({ t: 'str', v: r.s, line }); i = r.end; continue; }
      if (ch === '"') { const r = readStr(src, i + 1, line); T.push({ t: 'str', v: r.s, line }); i = r.end; continue; }
      if (ch === "'") {
        const e = src.indexOf("'", i + 1), nl = src.indexOf('\n', i + 1);
        if (e < 0 || (nl >= 0 && nl < e)) throw cErr('Apostrof \' nie jest zamknięty. Tekst w C# piszemy w cudzysłowie: "tak".', line, 'CS1010');
        let body = src.slice(i + 1, e); if (body[0] === '\\') body = ({ n: '\n', t: '\t', '\\': '\\', "'": "'", '"': '"' })[body[1]] || body[1];
        if (body.length !== 1) throw cErr('W apostrofach \'…\' może być tylko jeden znak (typ char). Tekst piszemy w cudzysłowie: "' + body + '".', line, 'CS1012');
        T.push({ t: 'str', v: body, ch: true, line }); i = e + 1; continue;
      }
      const op = OPS.find(o => src.startsWith(o, i));
      if (op) { T.push({ t: 'op', v: op, line }); i += op.length; continue; }
      if (ch === '„' || ch === '”' || ch === '“') throw cErr('Ten cudzysłów („ ”) jest z edytora tekstu. W kodzie używaj zwykłego " ".', line, 'CS1056');
      throw cErr('Nieoczekiwany znak „' + ch + '”.', line, 'CS1056');
    }
    T.push({ t: 'eof', v: '', line });
    return T;
  }
  function readStr(src, i, line, verbatim) {
    let s = '';
    while (true) {
      const c = src[i];
      if (c === undefined || (c === '\n' && !verbatim)) throw cErr('Tekst nie jest zamknięty — brakuje cudzysłowu " na końcu.', line, 'CS1010');
      if (c === '"') { if (verbatim && src[i + 1] === '"') { s += '"'; i += 2; continue; } return { s, end: i + 1 }; }
      if (c === '\\' && !verbatim) { const e = src[i + 1]; s += ({ n: '\n', t: '\t', '"': '"', '\\': '\\', '0': '\0', r: '' })[e] ?? e; i += 2; continue; }
      s += c; i++;
    }
  }

  /* ======================= PARSER ======================= */
  const MODS = new Set(['public', 'private', 'protected', 'internal', 'static', 'const', 'readonly', 'override', 'virtual', 'sealed', 'new']);
  const STMT_KW = new Set(['if', 'else', 'while', 'for', 'foreach', 'do', 'return', 'break', 'continue', 'yield', 'switch', 'case', 'default']);
  const TYPE_KW = new Set(['int', 'float', 'double', 'bool', 'string', 'void', 'var', 'long', 'char', 'object']);
  const CASTABLE = new Set(['int', 'float', 'double', 'bool', 'string', 'long', 'Vector2', 'Vector3', 'GameObject', 'char', 'KeyCode']);

  function Parser(toks) { this.T = toks; this.p = 0; }
  const P = Parser.prototype;
  P.peek = function (k) { return this.T[this.p + (k || 0)]; };
  P.next = function () { return this.T[this.p++]; };
  P.is = function (v, k) { const t = this.peek(k); return t.t === 'op' && t.v === v; };
  P.isId = function (v, k) { const t = this.peek(k); return t.t === 'id' && (v === undefined || t.v === v); };
  P.prevLine = function () { return (this.T[this.p - 1] || this.peek()).line; };
  P.eat = function (v) {
    if (this.is(v)) return this.next();
    const t = this.peek();
    if (v === ';') throw cErr('Brakuje średnika ; na końcu instrukcji.', this.prevLine(), 'CS1002');
    if (v === ')') throw cErr('Brakuje nawiasu ) — sprawdź, czy każdy ( ma swoją parę.', t.t === 'eof' ? this.prevLine() : t.line, 'CS1026');
    if (v === '}') throw cErr('Brakuje klamry } — każda { musi mieć swoją parę.', t.t === 'eof' ? this.prevLine() : t.line, 'CS1513');
    if (v === '{') throw cErr('Tu powinna być klamra { (początek bloku kodu).', t.line, 'CS1514');
    if (v === ']') throw cErr('Brakuje nawiasu ].', t.line, 'CS1003');
    throw cErr('Spodziewano się „' + v + '”, a jest „' + (t.v || 'koniec pliku') + '”.', t.line, 'CS1003');
  };
  P.ident = function (what) {
    const t = this.peek();
    if (t.t === 'id') return this.next();
    throw cErr('Tu powinna być nazwa' + (what ? ' (' + what + ')' : '') + ', a jest „' + (t.v || 'koniec pliku') + '”.', t.line, 'CS1001');
  };

  P.program = function () {
    const usings = [];
    while (this.isId('using')) {
      const l = this.next().line; let name = this.ident('przestrzeni nazw').v;
      while (this.is('.')) { this.next(); name += '.' + this.ident().v; }
      usings.push({ name, line: l }); this.eat(';');
    }
    while (this.is('[')) this.attrs();
    const mods = this.mods();
    if (!this.isId('class')) {
      const t = this.peek();
      if (t.t === 'eof') throw cErr('Plik jest pusty — brakuje klasy skryptu (public class … : MonoBehaviour).', t.line, 'CS1022');
      throw cErr('Kod musi być wewnątrz klasy: public class Nazwa : MonoBehaviour { … }. Zmienne i funkcje piszemy między jej klamrami.', t.line, 'CS0116');
    }
    const cl = this.next().line;
    const name = this.ident('klasy').v; let base = null;
    if (this.is(':')) { this.next(); base = this.ident('klasy bazowej').v; while (this.is('.')) { this.next(); base = this.ident().v; } }
    this.eat('{');
    const cls = { name, base, line: cl, fields: [], methods: [], isPublic: mods.has('public') };
    while (!this.is('}')) {
      if (this.peek().t === 'eof') throw cErr('Brakuje klamry } zamykającej klasę ' + name + '.', this.prevLine(), 'CS1513');
      this.member(cls);
    }
    this.next();
    if (this.peek().t !== 'eof') {
      const t = this.peek();
      throw cErr('Kod za klamrą } kończącą klasę. Wszystko musi być w środku klasy — może masz o jedną } za dużo wyżej?', t.line, 'CS1022');
    }
    return { usings, cls };
  };
  P.attrs = function () {
    const out = [];
    this.eat('[');
    do {
      const t = this.ident('atrybutu'); const a = { name: t.v, args: [], line: t.line };
      if (this.is('(')) { this.next(); if (!this.is(')')) { do a.args.push(this.expr()); while (this.is(',') && this.next()); } this.eat(')'); }
      out.push(a);
    } while (this.is(',') && this.next());
    this.eat(']');
    return out;
  };
  P.mods = function () { const s = new Set(); while (this.peek().t === 'id' && MODS.has(this.peek().v)) s.add(this.next().v); return s; };
  P.type = function () {
    const t = this.peek();
    if (t.t !== 'id') return null;
    let name = this.next().v;
    while (this.is('.') && this.isId(undefined, 1)) { this.next(); name = this.next().v; }
    if (this.is('<')) {
      const save = this.p; this.next(); const args = [];
      const a = this.type(); if (!a) { this.p = save; return name; }
      args.push(a);
      while (this.is(',')) { this.next(); const b = this.type(); if (!b) { this.p = save; return name; } args.push(b); }
      if (!this.is('>')) { this.p = save; return name; }
      this.next(); name += '<' + args.join(',') + '>';
    }
    while (this.is('[') && this.is(']', 1)) { this.next(); this.next(); name += '[]'; }
    return name;
  };
  P.member = function (cls) {
    let attrs = [];
    while (this.is('[')) attrs = attrs.concat(this.attrs());
    const line = this.peek().line;
    const mods = this.mods();
    if (this.isId('class') || this.isId('enum') || this.isId('struct')) throw cErr('W tym kursie skrypt ma jedną klasę — dodatkowe klasy/enum przenieś do osobnego pliku.', line, 'KP001');
    const t0 = this.peek();
    if (t0.t !== 'id') throw cErr('Nieoczekiwane „' + (t0.v || 'koniec pliku') + '” w klasie. W klasie mogą być tylko zmienne (pola) i funkcje (metody).', t0.line, 'CS1519');
    if (STMT_KW.has(t0.v)) throw cErr('Instrukcja „' + t0.v + '” musi być wewnątrz funkcji, np. w void Update() { … }.', t0.line, 'CS1519');
    if (this.isId(cls.name) && this.is('(', 1)) throw cErr('Skrypty Unity nie używają konstruktora — zamiast tego napisz void Awake() albo void Start().', line, 'KP002');
    const type = this.type();
    const nt = this.peek();
    if (nt.t === 'op' && nt.v === '(') {
      if (TYPE_KW.has(type) || /^[A-Z]/.test(type)) throw cErr('Funkcja musi mieć typ zwracany przed nazwą, np. void ' + type + '(). Bez typu C# jej nie rozpozna.', line, 'CS1520');
    }
    const name = this.ident('pola lub funkcji');
    if (this.is('(')) {
      this.next(); const params = [];
      if (!this.is(')')) {
        do { const pt = this.type(); if (!pt) throw cErr('Parametr potrzebuje typu, np. (int ile).', this.peek().line, 'CS1001'); const pn = this.ident('parametru'); params.push({ type: pt, name: pn.v, line: pn.line }); } while (this.is(',') && this.next());
      }
      this.eat(')');
      if (!this.is('{')) {
        if (this.is(';')) throw cErr('Funkcja ' + name.v + '() nie ma ciała — po nawiasie ) zamiast ; daj { … }.', name.line, 'CS0501');
        this.eat('{');
      }
      const body = this.block();
      cls.methods.push({ name: name.v, ret: type, params, body, line: name.line, isStatic: mods.has('static'), mods, endLine: this.prevLine() });
      return;
    }
    let first = true, nm = name;
    while (true) {
      if (!first) nm = this.ident('pola');
      first = false;
      let init = null;
      if (this.is('=')) { this.next(); init = this.is('{') ? this.arrInit() : this.expr(); }
      cls.fields.push({ name: nm.v, type, init, line: nm.line, isStatic: mods.has('static') || mods.has('const'), isConst: mods.has('const'), isPublic: mods.has('public'), attrs, mods });
      if (this.is(',')) { this.next(); continue; }
      break;
    }
    if (this.is('{')) throw cErr('Właściwości { get; set; } nie są w tym kursie potrzebne — użyj zwykłego pola: public int x;', this.peek().line, 'KP003');
    this.eat(';');
  };
  P.arrInit = function () {
    const l = this.eat('{').line; const items = [];
    if (!this.is('}')) { do { if (this.is('}')) break; items.push(this.expr()); } while (this.is(',') && this.next()); }
    this.eat('}');
    return { k: 'ArrInit', items, line: l };
  };
  P.block = function () {
    const l = this.eat('{').line; const body = [];
    while (!this.is('}')) {
      if (this.peek().t === 'eof') throw cErr('Brakuje klamry } — blok otwarty w linii ' + l + ' nie jest zamknięty.', this.prevLine(), 'CS1513');
      body.push(this.stmt());
    }
    this.next();
    return { k: 'Block', body, line: l };
  };
  P.tryDecl = function () {
    const save = this.p; const t0 = this.peek();
    if (t0.t !== 'id' || STMT_KW.has(t0.v) || ['new', 'return', 'this', 'true', 'false', 'null'].includes(t0.v)) return null;
    const ty = this.type();
    if (ty && this.peek().t === 'id' && !STMT_KW.has(this.peek().v)) {
      const n2 = this.peek(1);
      if (n2.t === 'op' && ['=', ';', ',', ')'].includes(n2.v)) return ty;
      if (n2.t === 'id' && n2.v === 'in') return ty;
      if (n2.t !== 'op' || !['.', '(', '['].includes(n2.v)) { this.p = save; return null; }
    }
    this.p = save; return null;
  };
  P.localDecl = function (ty, line) {
    const decls = [];
    do {
      const n = this.ident('zmiennej');
      let init = null;
      if (this.is('=')) { this.next(); init = this.is('{') ? this.arrInit() : this.expr(); }
      decls.push({ name: n.v, init, line: n.line });
    } while (this.is(',') && this.next());
    return { k: 'Local', type: ty, decls, line };
  };
  P.stmt = function () {
    const t = this.peek(), line = t.line;
    if (t.t === 'op' && t.v === '{') return this.block();
    if (t.t === 'op' && t.v === ';') { this.next(); return { k: 'Empty', line }; }
    if (t.t === 'id') {
      switch (t.v) {
        case 'if': {
          this.next(); this.eat('(');
          if (this.is(')')) throw cErr('Warunek w if (…) jest pusty.', line, 'CS1525');
          const c = this.expr(); this.eat(')');
          if (this.is(';')) throw cErr('Średnik zaraz po if (…) kończy instrukcję — kod w klamrach wykona się zawsze! Usuń ten ;', line, 'KP010');
          const a = this.stmt(); let b = null;
          if (this.isId('else')) { this.next(); b = this.stmt(); }
          return { k: 'If', c, a, b, line };
        }
        case 'else': throw cErr('else bez if — else musi stać zaraz po klamrze } bloku if.', line, 'CS1513');
        case 'while': { this.next(); this.eat('('); const c = this.expr(); this.eat(')'); if (this.is(';')) throw cErr('Średnik po while (…) tworzy pustą pętlę, która może się nie skończyć. Usuń ten ;', line, 'KP010'); return { k: 'While', c, body: this.stmt(), line }; }
        case 'do': { this.next(); const body = this.stmt(); if (!this.isId('while')) throw cErr('Po do { … } musi być while (warunek);', this.peek().line, 'CS1003'); this.next(); this.eat('('); const c = this.expr(); this.eat(')'); this.eat(';'); return { k: 'DoWhile', c, body, line }; }
        case 'for': {
          this.next(); this.eat('(');
          const init = [];
          if (!this.is(';')) { const ty = this.tryDecl(); if (ty) init.push(this.localDecl(ty, line)); else { do init.push({ k: 'Expr', e: this.expr(), line }); while (this.is(',') && this.next()); } }
          if (this.is(',')) throw cErr('W pętli for części oddziela się średnikami: for (int i = 0; i < 5; i++).', line, 'CS1002');
          this.eat(';');
          const c = this.is(';') ? null : this.expr(); this.eat(';');
          const it = [];
          if (!this.is(')')) { do it.push({ k: 'Expr', e: this.expr(), line }); while (this.is(',') && this.next()); }
          this.eat(')');
          if (this.is(';')) throw cErr('Średnik po for (…) tworzy pustą pętlę. Usuń ten ;', line, 'KP010');
          return { k: 'For', init, c, it, body: this.stmt(), line };
        }
        case 'foreach': {
          this.next(); this.eat('(');
          const ty = this.type(); if (!ty) throw cErr('foreach potrzebuje typu: foreach (GameObject wróg in wrogowie)', line, 'CS1001');
          const n = this.ident('zmiennej pętli');
          if (!this.isId('in')) throw cErr('W foreach brakuje słowa in: foreach (' + ty + ' ' + n.v + ' in kolekcja)', line, 'CS1515');
          this.next(); const e = this.expr(); this.eat(')');
          return { k: 'Foreach', type: ty, name: n.v, e, body: this.stmt(), line };
        }
        case 'return': { this.next(); const e = this.is(';') ? null : this.expr(); this.eat(';'); return { k: 'Return', e, line }; }
        case 'break': this.next(); this.eat(';'); return { k: 'Break', line };
        case 'continue': this.next(); this.eat(';'); return { k: 'Continue', line };
        case 'yield': {
          this.next();
          if (this.isId('break')) { this.next(); this.eat(';'); return { k: 'YieldBreak', line }; }
          if (!this.isId('return')) throw cErr('Po yield piszemy return, np. yield return new WaitForSeconds(1f);', line, 'CS1003');
          this.next(); const e = this.expr(); this.eat(';'); return { k: 'Yield', e, line };
        }
        case 'switch': throw cErr('switch nie jest obsługiwany w tym kursie — użyj if / else if.', line, 'KP004');
      }
      const ty = this.tryDecl();
      if (ty) { const d = this.localDecl(ty, line); this.eat(';'); return d; }
    }
    const e = this.expr();
    if (!['Assign', 'Call', 'Pre', 'Post', 'New'].includes(e.k)) {
      if (e.k === 'Bin' && e.op === '==') throw cErr('Samo porównanie == nic nie robi. Do przypisania wartości użyj jednego znaku =.', line, 'CS0201');
      if (this.peek().t === 'id' && e.k === 'Name') throw cErr('Nie rozumiem „' + e.n + ' ' + this.peek().v + '”. Jeśli to deklaracja zmiennej, sprawdź nazwę typu (wielkość liter!).', line, 'CS0246');
      throw cErr('To wyrażenie nic nie robi — instrukcją może być tylko przypisanie (=), wywołanie funkcji, ++ lub --.', line, 'CS0201');
    }
    this.eat(';');
    return { k: 'Expr', e, line };
  };

  // --- wyrażenia ---
  const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=']);
  P.expr = function () { return this.assign(); };
  P.assign = function () {
    const l = this.tern();
    if (this.peek().t === 'op' && ASSIGN.has(this.peek().v)) {
      const op = this.next().v, line = this.prevLine();
      if (!['Name', 'Member', 'Index'].includes(l.k)) throw cErr('Lewa strona przypisania musi być zmienną lub polem.', line, 'CS0131');
      const v = this.assign();
      return { k: 'Assign', op, t: l, v, line };
    }
    return l;
  };
  P.tern = function () {
    const c = this.bin(0);
    if (this.is('?')) { const line = this.next().line; const a = this.assign(); this.eat(':'); const b = this.assign(); return { k: 'Tern', c, a, b, line }; }
    return c;
  };
  const PREC = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
  P.bin = function (lv) {
    if (lv >= PREC.length) return this.unary();
    let l = this.bin(lv + 1);
    while (this.peek().t === 'op' && PREC[lv].includes(this.peek().v)) {
      const op = this.next().v, line = this.prevLine();
      const r = this.bin(lv + 1);
      l = { k: 'Bin', op, l, r, line };
    }
    if (lv === 2 && this.peek().t === 'op' && (this.peek().v === '&' || this.peek().v === '|')) throw cErr('Pojedyncze ' + this.peek().v + ' to operator bitowy. W warunkach używaj ' + this.peek().v + this.peek().v + '.', this.peek().line, 'KP005');
    if (lv === 0 && this.isId('and')) throw cErr('W C# zamiast and piszemy &&.', this.peek().line, 'CS1002');
    if (lv === 0 && this.isId('or')) throw cErr('W C# zamiast or piszemy ||.', this.peek().line, 'CS1002');
    return l;
  };
  P.unary = function () {
    const t = this.peek();
    if (t.t === 'op') {
      if (t.v === '!' || t.v === '-' || t.v === '+') { this.next(); const e = this.unary(); return { k: 'Unary', op: t.v, e, line: t.line }; }
      if (t.v === '++' || t.v === '--') { this.next(); const e = this.unary(); return { k: 'Pre', op: t.v, e, line: t.line }; }
      if (t.v === '(' && this.peek(1).t === 'id' && this.is(')', 2)) {
        const tn = this.peek(1).v, after = this.peek(3);
        if (CASTABLE.has(tn) && (after.t !== 'op' || ['(', '!', '-'].includes(after.v)) && after.t !== 'eof') {
          this.next(); this.next(); this.next();
          return { k: 'Cast', type: tn, e: this.unary(), line: t.line };
        }
      }
    }
    if (t.t === 'id' && t.v === 'not') throw cErr('W C# zaprzeczenie to !, np. if (!naZiemi).', t.line, 'CS1002');
    return this.postfix(this.primary());
  };
  P.args = function () {
    this.eat('('); const a = [];
    if (!this.is(')')) { do a.push(this.expr()); while (this.is(',') && this.next()); }
    this.eat(')'); return a;
  };
  P.postfix = function (e) {
    while (true) {
      const t = this.peek();
      if (t.t !== 'op') break;
      if (t.v === '.') {
        this.next(); const n = this.peek();
        if (n.t !== 'id') throw cErr('Po kropce powinna być nazwa pola lub funkcji.', n.line, 'CS1001');
        this.next();
        let gen = null;
        if (this.is('<')) { const save = this.p; this.next(); const ty = this.type(); if (ty && this.is('>') && this.is('(', 1)) { this.next(); gen = ty; } else this.p = save; }
        if (this.is('(')) { const line = n.line; e = { k: 'Call', f: { k: 'Member', o: e, n: n.v, line }, args: this.args(), gen, line }; }
        else e = { k: 'Member', o: e, n: n.v, line: n.line };
        continue;
      }
      if (t.v === '(') { e = { k: 'Call', f: e, args: this.args(), line: t.line }; continue; }
      if (t.v === '[') { this.next(); const i = this.expr(); this.eat(']'); e = { k: 'Index', o: e, i, line: t.line }; continue; }
      if (t.v === '++' || t.v === '--') { this.next(); e = { k: 'Post', op: t.v, e, line: t.line }; continue; }
      break;
    }
    return e;
  };
  P.primary = function () {
    const t = this.next();
    switch (t.t) {
      case 'num': return { k: 'Num', v: t.v, ty: t.ty, raw: t.raw, line: t.line };
      case 'str': return { k: 'Str', v: t.v, line: t.line };
      case 'istr': return this.interp(t);
      case 'op':
        if (t.v === '(') { const e = this.expr(); this.eat(')'); return { k: 'Paren', e, line: t.line }; }
        if (t.v === ')' ) throw cErr('Nieoczekiwany nawias ) — może jest o jeden za dużo?', t.line, 'CS1525');
        if (t.v === ';') throw cErr('Niedokończone wyrażenie przed średnikiem.', t.line, 'CS1525');
        throw cErr('Nieoczekiwane „' + t.v + '” w wyrażeniu.', t.line, 'CS1525');
      case 'eof': throw cErr('Niespodziewany koniec pliku — czegoś brakuje (nawias, klamra, średnik?).', t.line, 'CS1733');
    }
    switch (t.v) {
      case 'true': return { k: 'Bool', v: true, line: t.line };
      case 'false': return { k: 'Bool', v: false, line: t.line };
      case 'True': case 'False': throw cErr('W C# piszemy ' + t.v.toLowerCase() + ' małą literą.', t.line, 'CS0103');
      case 'null': return { k: 'Null', line: t.line };
      case 'this': return { k: 'This', line: t.line };
      case 'new': return this.newExpr(t.line);
      case 'typeof': throw cErr('typeof nie jest potrzebne w tym kursie.', t.line, 'KP004');
    }
    if (t.v === 'UnityEngine' && this.is('.')) { this.next(); return this.primary(); }
    if (this.is('<')) {
      const save = this.p; this.next(); const ty = this.type();
      if (ty && this.is('>') && this.is('(', 1)) { this.next(); return { k: 'Call', f: { k: 'Name', n: t.v, line: t.line }, args: this.args(), gen: ty, line: t.line }; }
      this.p = save;
    }
    return { k: 'Name', n: t.v, line: t.line };
  };
  P.newExpr = function (line) {
    if (this.is('[')) throw cErr('Po new podaj typ, np. new int[5].', line, 'CS1031');
    let ty = this.peek().t === 'id' ? this.next().v : null;
    if (!ty) throw cErr('Po new podaj typ, np. new Vector2(1f, 0f).', line, 'CS1031');
    if (this.is('<')) { const save = this.p; this.p--; const full = this.type(); if (full) ty = full; else this.p = save; }
    if (this.is('[')) {
      this.next();
      if (this.is(']')) { this.next(); const init = this.arrInit(); return { k: 'NewArr', et: ty, size: null, init, line }; }
      const size = this.expr(); this.eat(']');
      return { k: 'NewArr', et: ty, size, init: null, line };
    }
    let args = [];
    if (this.is('(')) args = this.args();
    else if (!this.is('{')) throw cErr('Po new ' + ty + ' brakuje nawiasów (), np. new ' + ty + '().', line, 'CS1526');
    let init = null;
    if (this.is('{')) init = this.arrInit();
    return { k: 'New', type: ty, args, init, line };
  };
  P.interp = function (t) {
    const s = t.v, parts = []; let i = 0, buf = '';
    while (i < s.length) {
      const c = s[i];
      if (c === '{' && s[i + 1] === '{') { buf += '{'; i += 2; continue; }
      if (c === '}' && s[i + 1] === '}') { buf += '}'; i += 2; continue; }
      if (c === '{') {
        let d = 1, j = i + 1, inS = false;
        while (j < s.length && d) { const q = s[j]; if (q === '"') inS = !inS; else if (!inS && q === '{') d++; else if (!inS && q === '}') d--; if (d) j++; }
        if (d) throw cErr('W tekście $"…" brakuje klamry } po {.', t.line, 'CS8076');
        let inner = s.slice(i + 1, j), fmt = null;
        const m = /^(.*?):([A-Za-z0-9.#]+)$/.exec(inner); if (m && !/\?/.test(m[1])) { inner = m[1]; fmt = m[2]; }
        if (!inner.trim()) throw cErr('Pusta klamra {} w tekście $"…" — wpisz w nią nazwę zmiennej.', t.line, 'CS1733');
        const sub = new Parser(lex(inner).map(x => Object.assign(x, { line: t.line })));
        const e = sub.expr();
        if (sub.peek().t !== 'eof') throw cErr('Niezrozumiałe wyrażenie w {' + inner + '}.', t.line, 'CS1525');
        if (buf) parts.push(buf); buf = '';
        parts.push({ e, fmt }); i = j + 1; continue;
      }
      if (c === '}') throw cErr('Pojedyncza } w tekście $"…". Żeby wypisać klamrę, napisz }}.', t.line, 'CS8086');
      buf += c; i++;
    }
    if (buf) parts.push(buf);
    return { k: 'IStr', parts, line: t.line };
  }

  function parse(src) { const p = new Parser(lex(src)); return p.program(); }

  /* ======================= WARTOŚCI ======================= */
  class Vec {
    constructor(x, y, z, d) { this.x = x; this.y = y; this.z = z || 0; this.d = d || 3; }
    add(b) { return new Vec(this.x + b.x, this.y + b.y, this.z + b.z, this.d); }
    sub(b) { return new Vec(this.x - b.x, this.y - b.y, this.z - b.z, this.d); }
    mul(k) { return new Vec(this.x * k, this.y * k, this.z * k, this.d); }
    get mag() { return Math.hypot(this.x, this.y, this.z); }
    norm() { const m = this.mag; return m > 1e-5 ? this.mul(1 / m) : new Vec(0, 0, 0, this.d); }
    as(d) { return new Vec(this.x, this.y, d === 2 ? 0 : this.z, d); }
    with(k, v) { const o = new Vec(this.x, this.y, this.z, this.d); o[k] = v; return o; }
    eq(b) { return b instanceof Vec && this.sub(b).mag < 1e-5; }
  }
  const V2 = (x, y) => new Vec(x, y, 0, 2), V3 = (x, y, z) => new Vec(x, y, z || 0, 3);
  class Col { constructor(r, g, b, a) { this.r = r; this.g = g; this.b = b; this.a = a === undefined ? 1 : a; } with(k, v) { const c = new Col(this.r, this.g, this.b, this.a); c[k] = v; return c; } }
  class Quat { constructor(x, y, z) { this.ex = x || 0; this.ey = y || 0; this.ez = z || 0; } }
  const ffloat = (v) => {
    if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : v < 0 ? '-Infinity' : 'NaN';
    if (Number.isInteger(v)) return String(v);
    let s = Number(Math.fround(v).toPrecision(7)).toString();
    if (/e/.test(s)) s = Number(v.toFixed(7)).toString();
    return s;
  };
  const fmtN = (v, f) => {
    const m = /^[Ff](\d*)$/.exec(f || '');
    if (m) return v.toFixed(m[1] === '' ? 2 : +m[1]);
    if (/^N(\d*)$/.test(f || '')) return v.toFixed(+(f.slice(1) || 2));
    if (/^0(\.0+)?$/.test(f || '')) return v.toFixed(f.includes('.') ? f.split('.')[1].length : 0);
    if (/^0\.#+$/.test(f || '')) return String(Number(v.toFixed(f.split('.')[1].length)));
    if (/^D(\d+)$/.test(f || '')) return String(Math.trunc(v)).padStart(+f.slice(1), '0');
    return null;
  };
  function str(v, ty, fmt) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') {
      if (fmt) { const r = fmtN(v, fmt); if (r !== null) return r; }
      if (ty === 'int' || ty === 'KeyCode') return String(v);
      return ffloat(v);
    }
    if (typeof v === 'boolean') return v ? 'True' : 'False';
    if (typeof v === 'string') return v;
    if (v instanceof Vec) { const f = (n) => n.toFixed(2); return '(' + f(v.x) + ', ' + f(v.y) + (v.d === 3 ? ', ' + f(v.z) : '') + ')'; }
    if (v instanceof Col) return 'RGBA(' + [v.r, v.g, v.b, v.a].map(n => n.toFixed(3)).join(', ') + ')';
    if (v instanceof Quat) return '(' + [v.ex, v.ey, v.ez].map(n => n.toFixed(1)).join(', ') + ')';
    if (v.key) return v.key;
    if (v.isGO) return v.destroyed ? 'null' : v.name + ' (UnityEngine.GameObject)';
    if (v.comp) return v.go.destroyed ? 'null' : v.go.name + ' (UnityEngine.' + (v.comp === 'Script' ? v.inst.cls.name : v.comp) + ')';
    if (v.list) return 'System.Collections.Generic.List`1[' + v.et + ']';
    if (Array.isArray(v)) return v.et + '[]';
    if (v.wait !== undefined) return 'UnityEngine.WaitForSeconds';
    return String(v);
  }
  const KEYCODES = ['None', 'LeftArrow', 'RightArrow', 'UpArrow', 'DownArrow', 'Space', 'Return', 'Escape', 'LeftShift', 'RightShift', 'LeftControl', 'Tab', 'Backspace',
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
    'Alpha0', 'Alpha1', 'Alpha2', 'Alpha3', 'Alpha4', 'Alpha5', 'Alpha6', 'Alpha7', 'Alpha8', 'Alpha9', 'Mouse0'];
  class Enum { constructor(type, key) { this.type = type; this.key = key; } }
  const ENUMS = { KeyCode: KEYCODES, ForceMode2D: ['Force', 'Impulse'], RigidbodyType2D: ['Dynamic', 'Kinematic', 'Static'] };
  const enumCache = {}; const en = (t, k) => { const id = t + '.' + k; return enumCache[id] || (enumCache[id] = new Enum(t, k)); };
  const KEYNAMES = { left: 'LeftArrow', right: 'RightArrow', up: 'UpArrow', down: 'DownArrow', space: 'Space', return: 'Return', enter: 'Return', escape: 'Escape', 'left shift': 'LeftShift', 'right shift': 'RightShift', tab: 'Tab', backspace: 'Backspace' };
  'abcdefghijklmnopqrstuvwxyz'.split('').forEach(c => { KEYNAMES[c] = c.toUpperCase(); });
  '0123456789'.split('').forEach(c => { KEYNAMES[c] = 'Alpha' + c; });

  /* ======================= TYPY ======================= */
  const NUM = { int: 1, long: 1, float: 2, double: 3 };
  const VALUE_T = new Set(['int', 'long', 'float', 'double', 'bool', 'Vector2', 'Vector3', 'Quaternion', 'Color', 'KeyCode', 'ForceMode2D', 'RigidbodyType2D', 'char']);
  const COMPS = ['Transform', 'Rigidbody2D', 'SpriteRenderer', 'BoxCollider2D', 'Collider2D', 'Text', 'CircleCollider2D'];
  const ALIAS = { TMP_Text: 'Text', TextMeshProUGUI: 'Text', Single: 'float', Int32: 'int', Boolean: 'bool', String: 'string', Double: 'double', CircleCollider2D: 'BoxCollider2D' };
  const BASIC = new Set(['int', 'long', 'float', 'double', 'bool', 'string', 'void', 'var', 'object', 'char', 'Vector2', 'Vector3', 'Quaternion', 'Color', 'KeyCode', 'GameObject', 'Transform', 'Rigidbody2D', 'SpriteRenderer', 'BoxCollider2D', 'Collider2D', 'Collision2D', 'Text', 'IEnumerator', 'WaitForSeconds', 'Coroutine', 'ForceMode2D', 'RigidbodyType2D', 'Scene', 'MonoBehaviour']);
  const isArr = (t) => typeof t === 'string' && t.endsWith('[]');
  const isList = (t) => typeof t === 'string' && /^List<.+>$/.test(t);
  const elemOf = (t) => isArr(t) ? t.slice(0, -2) : isList(t) ? t.slice(5, -1) : 'any';
  const isNum = (t) => !!NUM[t];
  const isVec = (t) => t === 'Vector2' || t === 'Vector3';
  const isRef = (t) => !VALUE_T.has(t);
  function normT(t) {
    if (!t) return t;
    if (ALIAS[t]) return ALIAS[t];
    if (isArr(t)) return normT(t.slice(0, -2)) + '[]';
    const m = /^List<(.+)>$/.exec(t); if (m) return 'List<' + normT(m[1]) + '>';
    return t;
  }
  const HINT_T = { Rigidbody: 'Rigidbody2D (w grze 2D)', Collider: 'Collider2D (w grze 2D)', Collision: 'Collision2D (w grze 2D)', BoxCollider: 'BoxCollider2D', Vector: 'Vector2 albo Vector3', String: 'string', Bool: 'bool', Int: 'int', Float: 'float', integer: 'int', boolean: 'bool', Image: 'SpriteRenderer', TextMeshPro: 'TMP_Text', list: 'List<…>', Array: 'tablica, np. int[]', Rigidbody2d: 'Rigidbody2D', Vector2d: 'Vector2', Gameobject: 'GameObject', gameObject: 'GameObject (typ piszemy wielką literą)', transform: 'Transform (typ piszemy wielką literą)' };
  function suggest(name, pool) {
    const low = name.toLowerCase();
    const exact = pool.find(p => p.toLowerCase() === low && p !== name);
    if (exact) return exact;
    let best = null, bd = 3;
    pool.forEach(p => { const d = lev(low, p.toLowerCase()); if (d < bd && Math.abs(p.length - name.length) <= 2) { bd = d; best = p; } });
    return name.length > 3 ? best : null;
  }
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function assignable(from, to) {
    if (from === to || from === 'any' || to === 'any' || to === 'object' || to === 'var') return true;
    if (from === 'null') return isRef(to);
    if (NUM[from] && NUM[to]) return NUM[from] <= NUM[to];
    if (isVec(from) && isVec(to)) return true;
    if (from === 'BoxCollider2D' && to === 'Collider2D') return true;
    if (from === 'Collider2D' && to === 'BoxCollider2D') return false;
    if (from === 'char' && (to === 'string' || NUM[to])) return to !== 'string';
    if (isArr(from) && isArr(to)) return assignable(elemOf(from), elemOf(to)) && elemOf(from) === elemOf(to);
    if (to === 'IEnumerator' && from === 'Coroutine') return false;
    return false;
  }
  function hasDouble(n) {
    if (!n || typeof n !== 'object') return false;
    if (n.k === 'Num' && n.ty === 'double') return n;
    for (const k of ['l', 'r', 'e', 'a', 'b', 'c', 'v']) { const h = hasDouble(n[k]); if (h) return h; }
    if (n.args) for (const a of n.args) { const h = hasDouble(a); if (h) return h; }
    return false;
  }
  function convErr(from, to, node, line, what) {
    const lit = node && node.k === 'Num' && node.ty === 'double';
    if (from === 'double' && to === 'float') {
      if (lit) return cErr('Liczba ' + node.raw + ' to w C# typ double, a ' + (what || 'zmienna') + ' jest typu float. Dopisz f na końcu: ' + node.raw + 'f', line, 'CS0664');
      const d = hasDouble(node);
      if (d) return cErr('Wynik jest typu double, bo ' + d.raw + ' nie ma końcówki f. Napisz ' + d.raw + 'f — wtedy wynik będzie float.', line, 'CS0266');
      if (node && node.k === 'Call' && node.f.k === 'Member' && node.f.o.k === 'Name' && node.f.o.n === 'Math') return cErr('Math.' + node.f.n + ' zwraca double. W Unity używaj Mathf.' + node.f.n + ' — zwraca float.', line, 'CS0266');
      return cErr('Nie można niejawnie zamienić double na float. Dodaj (float) przed wyrażeniem albo f przy liczbach.', line, 'CS0266');
    }
    if ((from === 'float' || from === 'double') && (to === 'int' || to === 'long')) {
      if (node && node.k === 'Num' && Number.isInteger(node.v)) return cErr(node.raw + ' ma kropkę albo końcówkę f, więc to liczba typu ' + from + ', a ' + (what || 'zmienna') + ' jest typu int. Napisz po prostu ' + node.v + '.', line, 'CS0266');
      if (lit || (node && node.k === 'Num')) return cErr('Liczba z ułamkiem (' + node.raw + ') nie zmieści się w ' + (what || 'zmiennej') + ' typu int — int to liczby całkowite. Zmień typ na float albo wpisz liczbę całkowitą.', line, 'CS0266');
      return cErr('Wynik jest typu ' + from + ', a ' + (what || 'zmienna') + ' jest typu int. Int nie ma części ułamkowej — zaokrąglij: Mathf.RoundToInt(…) albo obetnij: (int)(…). Możesz też zmienić typ na float.', line, 'CS0266');
    }
    if (from === 'string' && (NUM[to] || to === 'bool')) return cErr('Tekst (string) nie zamieni się sam w ' + to + '. Liczby pisz bez cudzysłowów, np. 5 zamiast "5".', line, 'CS0029');
    if (NUM[from] && to === 'string') return cErr('Liczby nie można wpisać do zmiennej typu string. Użyj .ToString() albo połącz z tekstem: "" + liczba.', line, 'CS0029');
    if (from === 'bool' && NUM[to]) return cErr('Wartości bool (true/false) nie można zapisać jako liczby.', line, 'CS0029');
    if (NUM[from] && to === 'bool') return cErr('Liczby nie można zapisać jako bool. W warunku porównaj ją, np. (x > 0). Jeśli chciałeś porównać, użyj == zamiast =.', line, 'CS0029');
    if (from === 'GameObject' && COMPS.includes(to)) return cErr('To GameObject, a potrzebny jest komponent ' + to + '. Użyj .GetComponent<' + to + '>().', line, 'CS0029');
    if (COMPS.includes(from) && to === 'GameObject') return cErr('To komponent ' + from + ', a potrzebny jest GameObject. Dopisz .gameObject.', line, 'CS0029');
    if (from === 'Collider2D' && to === 'Collision2D') return cErr('Wyzwalacz daje Collider2D, nie Collision2D.', line, 'CS0029');
    if (from === 'IEnumerator' && to === 'void') return cErr('Ta funkcja nic nie zwraca.', line, 'CS0029');
    if (from === 'void') return cErr('Ta funkcja nic nie zwraca (void), więc nie ma czego zapisać.', line, 'CS0029');
    return cErr('Nie można zamienić typu ' + from + ' na ' + to + '.', line, 'CS0029');
  }

  /* ======================= API UNITY (typy + działanie) ======================= */
  // prop: {t, get(o,rt), set?(o,v,rt)}, method: {sig(argT, n) -> retT, f(o, args, rt, n)}
  const nArgs = (n, min, max, name) => { if (n.args.length < min || n.args.length > max) throw cErr(name + ' przyjmuje ' + (min === max ? min : min + '–' + max) + ' argument' + (max === 1 ? '' : 'y') + ', a podano ' + n.args.length + '.', n.line, 'CS1501'); };
  const need = (t, want, n, i, name) => { if (!assignable(t, want)) { const e = convErr(t, want, n.args[i], n.line, 'argument ' + (i + 1) + ' funkcji ' + name); e.message = name + ': ' + e.message; throw e; } };
  const sig = (types, ret, name) => (at, n) => { nArgs(n, types.length, types.length, name); types.forEach((t, i) => need(at[i], t, n, i, name)); return ret; };
  const numRet = (at) => at.some(t => t === 'double') ? 'double' : at.every(t => t === 'int') ? 'int' : 'float';
  const numSig = (min, max, name, intOK) => (at, n) => { nArgs(n, min, max, name); at.forEach((t, i) => { if (!isNum(t) && t !== 'any') throw cErr(name + ': argument ' + (i + 1) + ' musi być liczbą, a jest ' + t + '.', n.line, 'CS1503'); }); const r = numRet(at); return intOK ? r : (r === 'int' ? 'float' : r); };
  const P_ = (t, get, set) => ({ t, get, set });
  const M_ = (sg, f) => ({ sig: sg, f });
  const vecArgs = (at, n, name) => at.forEach((t, i) => { if (!isVec(t) && t !== 'any') throw cErr(name + ': argument ' + (i + 1) + ' musi być wektorem, a jest ' + t + '.', n.line, 'CS1503'); });
  const asV = (v, d) => v.d === d ? v : v.as(d);

  const STATIC = {};
  STATIC.Debug = {
    Log: M_((at, n) => { nArgs(n, 1, 2, 'Debug.Log'); return 'void'; }, (o, a, rt, n) => rt.log(str(a[0], n.args[0].ty), 'log', n.line)),
    LogWarning: M_((at, n) => { nArgs(n, 1, 2, 'Debug.LogWarning'); return 'void'; }, (o, a, rt, n) => rt.log(str(a[0], n.args[0].ty), 'warn', n.line)),
    LogError: M_((at, n) => { nArgs(n, 1, 2, 'Debug.LogError'); return 'void'; }, (o, a, rt, n) => rt.log(str(a[0], n.args[0].ty), 'error', n.line)),
  };
  STATIC.Time = {
    deltaTime: P_('float', (o, rt) => rt.inFixed ? FIXED : rt.dt),
    time: P_('float', (o, rt) => rt.t),
    fixedDeltaTime: P_('float', () => FIXED),
    timeScale: P_('float', (o, rt) => rt.timeScale, (o, v, rt) => { rt.timeScale = Math.max(0, v); }),
    frameCount: P_('int', (o, rt) => rt.frame),
    unscaledDeltaTime: P_('float', (o, rt) => rt.rawDt),
  };
  const mf = (name, f, intOK, min, max) => M_(numSig(min || 1, max || min || 1, 'Mathf.' + name, intOK), (o, a) => f(...a));
  STATIC.Mathf = {
    PI: P_('float', () => Math.PI), Infinity: P_('float', () => Infinity), Deg2Rad: P_('float', () => Math.PI / 180), Rad2Deg: P_('float', () => 180 / Math.PI), Epsilon: P_('float', () => 1.4e-45),
    Abs: mf('Abs', Math.abs, true), Sqrt: mf('Sqrt', Math.sqrt), Sin: mf('Sin', Math.sin), Cos: mf('Cos', Math.cos), Tan: mf('Tan', Math.tan),
    Atan2: mf('Atan2', Math.atan2, false, 2), Atan: mf('Atan', Math.atan), Pow: mf('Pow', Math.pow, false, 2), Exp: mf('Exp', Math.exp), Log: mf('Log', Math.log, false, 1, 2),
    Min: mf('Min', (...a) => Math.min(...a), true, 2, 9), Max: mf('Max', (...a) => Math.max(...a), true, 2, 9),
    Clamp: mf('Clamp', (v, a, b) => Math.min(b, Math.max(a, v)), true, 3), Clamp01: mf('Clamp01', (v) => Math.min(1, Math.max(0, v))),
    Floor: mf('Floor', Math.floor), Ceil: mf('Ceil', Math.ceil), Round: mf('Round', (v) => roundEven(v)), Sign: mf('Sign', (v) => v >= 0 ? 1 : -1),
    Lerp: mf('Lerp', (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t)), false, 3), LerpUnclamped: mf('LerpUnclamped', (a, b, t) => a + (b - a) * t, false, 3),
    MoveTowards: mf('MoveTowards', (a, b, d) => Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d, false, 3),
    Repeat: mf('Repeat', (t, l) => t - Math.floor(t / l) * l, false, 2), PingPong: mf('PingPong', (t, l) => { const r = t - Math.floor(t / (l * 2)) * l * 2; return l - Math.abs(r - l); }, false, 2),
    RoundToInt: M_((at, n) => { numSig(1, 1, 'Mathf.RoundToInt')(at, n); return 'int'; }, (o, a) => roundEven(a[0])),
    FloorToInt: M_((at, n) => { numSig(1, 1, 'Mathf.FloorToInt')(at, n); return 'int'; }, (o, a) => Math.floor(a[0])),
    CeilToInt: M_((at, n) => { numSig(1, 1, 'Mathf.CeilToInt')(at, n); return 'int'; }, (o, a) => Math.ceil(a[0])),
    Approximately: M_((at, n) => { numSig(2, 2, 'Mathf.Approximately')(at, n); return 'bool'; }, (o, a) => Math.abs(a[0] - a[1]) < 1e-5),
  };
  function roundEven(v) { const r = Math.round(v); return (Math.abs(v % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r; }
  const md = (name, f, intOK, min, max) => M_((at, n) => { nArgs(n, min || 1, max || min || 1, 'Math.' + name); const r = numRet(at); return intOK && r === 'int' ? 'int' : 'double'; }, (o, a) => f(...a));
  STATIC.Math = {
    PI: P_('double', () => Math.PI), Sqrt: md('Sqrt', Math.sqrt), Abs: md('Abs', Math.abs, true), Sin: md('Sin', Math.sin), Cos: md('Cos', Math.cos), Pow: md('Pow', Math.pow, false, 2),
    Max: md('Max', Math.max, true, 2), Min: md('Min', Math.min, true, 2), Round: md('Round', roundEven), Floor: md('Floor', Math.floor), Atan2: md('Atan2', Math.atan2, false, 2),
  };
  STATIC.Random = {
    Range: M_((at, n) => { nArgs(n, 2, 2, 'Random.Range'); at.forEach((t, i) => { if (!isNum(t) && t !== 'any') throw cErr('Random.Range: argument ' + (i + 1) + ' musi być liczbą.', n.line, 'CS1503'); }); n.intRange = at.every(t => t === 'int' || t === 'long'); return n.intRange ? 'int' : at.includes('double') ? (() => { throw convErr('double', 'float', hasDouble(n), n.line, 'argument Random.Range'); })() : 'float'; },
      (o, a, rt, n) => n.intRange ? (a[1] <= a[0] ? a[0] : a[0] + Math.floor(rt.rand() * (a[1] - a[0]))) : a[0] + rt.rand() * (a[1] - a[0])),
    value: P_('float', (o, rt) => rt.rand()),
    insideUnitCircle: P_('Vector2', (o, rt) => { const a = rt.rand() * Math.PI * 2, r = Math.sqrt(rt.rand()); return V2(Math.cos(a) * r, Math.sin(a) * r); }),
  };
  function keyOf(a0, at0, n, rt) {
    if (a0 instanceof Enum) return a0.key;
    if (typeof a0 === 'string') { const k = KEYNAMES[a0]; if (!k) throw rErr('ArgumentException', 'Unity nie zna klawisza o nazwie "' + a0 + '". Nazwy tekstowe to np. "left", "space", "a". Pewniej użyć KeyCode.' + (suggest(a0, KEYCODES) || 'LeftArrow') + ' — literówkę w KeyCode wyłapie kompilator.', n.line); return k; }
    return 'None';
  }
  const keySig = (name) => (at, n) => { nArgs(n, 1, 1, 'Input.' + name); if (at[0] !== 'KeyCode' && at[0] !== 'string' && at[0] !== 'any') throw cErr('Input.' + name + ' potrzebuje klawisza, np. KeyCode.Space, a dostał ' + at[0] + '.', n.line, 'CS1503'); return 'bool'; };
  const AXES = { Horizontal: 1, Vertical: 1 };
  const axisSig = (name) => (at, n) => { nArgs(n, 1, 1, 'Input.' + name); if (at[0] !== 'string') throw cErr('Input.' + name + ' potrzebuje nazwy osi w cudzysłowie: "Horizontal" albo "Vertical".', n.line, 'CS1503'); return 'float'; };
  const axisName = (a, n) => { if (!AXES[a]) throw rErr('ArgumentException', 'Oś „' + a + '” nie istnieje (Input Axis ' + a + ' is not setup). Nazwy osi: "Horizontal", "Vertical" — wielkość liter ma znaczenie.', n.line); return a; };
  const BUTTONS = { Jump: 'Space', Fire1: 'LeftControl', Submit: 'Return', Cancel: 'Escape' };
  const btnSig = (name) => (at, n) => { nArgs(n, 1, 1, 'Input.' + name); if (at[0] !== 'string') throw cErr('Input.' + name + ' potrzebuje nazwy przycisku w cudzysłowie, np. "Jump".', n.line, 'CS1503'); return 'bool'; };
  const btn = (a, n) => { if (!BUTTONS[a]) throw rErr('ArgumentException', 'Przycisk „' + a + '” nie istnieje (Input Button ' + a + ' is not setup). Dostępne: "Jump", "Fire1", "Submit", "Cancel".', n.line); return BUTTONS[a]; };
  STATIC.Input = {
    GetKey: M_(keySig('GetKey'), (o, a, rt, n) => rt.keys.has(keyOf(a[0], 0, n, rt))),
    GetKeyDown: M_(keySig('GetKeyDown'), (o, a, rt, n) => { const k = keyOf(a[0], 0, n, rt); return rt.keys.has(k) && !rt.prevKeys.has(k); }),
    GetKeyUp: M_(keySig('GetKeyUp'), (o, a, rt, n) => { const k = keyOf(a[0], 0, n, rt); return !rt.keys.has(k) && rt.prevKeys.has(k); }),
    GetAxisRaw: M_(axisSig('GetAxisRaw'), (o, a, rt, n) => rt.axisRaw(axisName(a[0], n))),
    GetAxis: M_(axisSig('GetAxis'), (o, a, rt, n) => rt.axisSmooth[axisName(a[0], n)]),
    GetButton: M_(btnSig('GetButton'), (o, a, rt, n) => rt.keys.has(btn(a[0], n))),
    GetButtonDown: M_(btnSig('GetButtonDown'), (o, a, rt, n) => { const k = btn(a[0], n); return rt.keys.has(k) && !rt.prevKeys.has(k); }),
    GetButtonUp: M_(btnSig('GetButtonUp'), (o, a, rt, n) => { const k = btn(a[0], n); return !rt.keys.has(k) && rt.prevKeys.has(k); }),
    anyKey: P_('bool', (o, rt) => rt.keys.size > 0),
    anyKeyDown: P_('bool', (o, rt) => [...rt.keys].some(k => !rt.prevKeys.has(k))),
  };
  const vecStatic = (d) => {
    const T = d === 2 ? 'Vector2' : 'Vector3', mk = (x, y, z) => new Vec(x, y, z, d);
    const o = {
      zero: P_(T, () => mk(0, 0, 0)), one: P_(T, () => mk(1, 1, d === 2 ? 0 : 1)), up: P_(T, () => mk(0, 1, 0)), down: P_(T, () => mk(0, -1, 0)),
      left: P_(T, () => mk(-1, 0, 0)), right: P_(T, () => mk(1, 0, 0)),
      Distance: M_((at, n) => { nArgs(n, 2, 2, T + '.Distance'); vecArgs(at, n, T + '.Distance'); return 'float'; }, (o2, a) => asV(a[0], d).sub(asV(a[1], d)).mag),
      MoveTowards: M_((at, n) => { nArgs(n, 3, 3, T + '.MoveTowards'); vecArgs(at.slice(0, 2), n, T + '.MoveTowards'); need(at[2], 'float', n, 2, T + '.MoveTowards'); return T; },
        (o2, a) => { const A = asV(a[0], d), B = asV(a[1], d), df = B.sub(A), m = df.mag; return m <= a[2] || m < 1e-9 ? B : A.add(df.mul(a[2] / m)); }),
      Lerp: M_((at, n) => { nArgs(n, 3, 3, T + '.Lerp'); vecArgs(at.slice(0, 2), n, T + '.Lerp'); need(at[2], 'float', n, 2, T + '.Lerp'); return T; },
        (o2, a) => { const t = Math.min(1, Math.max(0, a[2])); return asV(a[0], d).add(asV(a[1], d).sub(asV(a[0], d)).mul(t)); }),
      Dot: M_((at, n) => { nArgs(n, 2, 2, T + '.Dot'); vecArgs(at, n, T + '.Dot'); return 'float'; }, (o2, a) => a[0].x * a[1].x + a[0].y * a[1].y + (d === 3 ? a[0].z * a[1].z : 0)),
      ClampMagnitude: M_((at, n) => { nArgs(n, 2, 2, T + '.ClampMagnitude'); return T; }, (o2, a) => { const v = asV(a[0], d); return v.mag > a[1] ? v.norm().mul(a[1]) : v; }),
    };
    if (d === 3) { o.forward = P_(T, () => mk(0, 0, 1)); o.back = P_(T, () => mk(0, 0, -1)); }
    return o;
  };
  STATIC.Vector2 = vecStatic(2); STATIC.Vector3 = vecStatic(3);
  STATIC.Quaternion = {
    identity: P_('Quaternion', () => new Quat(0, 0, 0)),
    Euler: M_((at, n) => { nArgs(n, 3, 3, 'Quaternion.Euler'); at.forEach((t, i) => need(t, 'float', n, i, 'Quaternion.Euler')); return 'Quaternion'; }, (o, a) => new Quat(a[0], a[1], a[2])),
  };
  const colP = (r, g, b, a) => P_('Color', () => new Col(r, g, b, a));
  STATIC.Color = { white: colP(1, 1, 1), black: colP(0, 0, 0), red: colP(1, 0, 0), green: colP(0, 1, 0), blue: colP(0, 0, 1), yellow: colP(1, 0.92, 0.016), cyan: colP(0, 1, 1), magenta: colP(1, 0, 1), gray: colP(0.5, 0.5, 0.5), clear: colP(0, 0, 0, 0) };
  const goSig = (name, ret, nArg) => (at, n) => { nArgs(n, nArg, nArg, name); if (nArg) need(at[0], 'string', n, 0, name); return ret; };
  STATIC.GameObject = {
    FindGameObjectsWithTag: M_(goSig('GameObject.FindGameObjectsWithTag', 'GameObject[]', 1), (o, a, rt, n) => { rt.checkTag(a[0], n); const r = rt.objs.filter(g => g.active && !g.destroyed && g.tag === a[0]); r.et = 'GameObject'; return r; }),
    FindWithTag: M_(goSig('GameObject.FindWithTag', 'GameObject', 1), (o, a, rt, n) => { rt.checkTag(a[0], n); return rt.objs.find(g => g.active && !g.destroyed && g.tag === a[0]) || null; }),
    FindGameObjectWithTag: M_(goSig('GameObject.FindGameObjectWithTag', 'GameObject', 1), (o, a, rt, n) => { rt.checkTag(a[0], n); return rt.objs.find(g => g.active && !g.destroyed && g.tag === a[0]) || null; }),
    Find: M_(goSig('GameObject.Find', 'GameObject', 1), (o, a, rt) => rt.objs.find(g => g.active && !g.destroyed && g.name === a[0]) || null),
  };
  const ppSig = (name, ret, kind) => (at, n) => {
    nArgs(n, kind === 'get' ? 1 : kind === 'key' ? 1 : 2, kind === 'get' ? 2 : kind === 'key' ? 1 : 2, 'PlayerPrefs.' + name);
    need(at[0], 'string', n, 0, 'PlayerPrefs.' + name);
    if (at.length > 1) need(at[1], ret === 'void' ? (name.includes('Int') ? 'int' : name.includes('Float') ? 'float' : 'string') : ret, n, 1, 'PlayerPrefs.' + name);
    return ret;
  };
  STATIC.PlayerPrefs = {
    SetInt: M_(ppSig('SetInt', 'void', 'set'), (o, a, rt) => { rt.prefs[a[0]] = { t: 'i', v: a[1] }; rt.prefsDirty = true; }),
    SetFloat: M_(ppSig('SetFloat', 'void', 'set'), (o, a, rt) => { rt.prefs[a[0]] = { t: 'f', v: a[1] }; rt.prefsDirty = true; }),
    SetString: M_(ppSig('SetString', 'void', 'set'), (o, a, rt) => { rt.prefs[a[0]] = { t: 's', v: a[1] }; rt.prefsDirty = true; }),
    GetInt: M_(ppSig('GetInt', 'int', 'get'), (o, a, rt) => { const p = rt.prefs[a[0]]; return p && p.t === 'i' ? p.v : (a.length > 1 ? a[1] : 0); }),
    GetFloat: M_(ppSig('GetFloat', 'float', 'get'), (o, a, rt) => { const p = rt.prefs[a[0]]; return p && p.t === 'f' ? p.v : (a.length > 1 ? a[1] : 0); }),
    GetString: M_(ppSig('GetString', 'string', 'get'), (o, a, rt) => { const p = rt.prefs[a[0]]; return p && p.t === 's' ? p.v : (a.length > 1 ? a[1] : ''); }),
    HasKey: M_(ppSig('HasKey', 'bool', 'key'), (o, a, rt) => !!rt.prefs[a[0]]),
    DeleteKey: M_(ppSig('DeleteKey', 'void', 'key'), (o, a, rt) => { delete rt.prefs[a[0]]; rt.prefsDirty = true; }),
    DeleteAll: M_((at, n) => { nArgs(n, 0, 0, 'PlayerPrefs.DeleteAll'); return 'void'; }, (o, a, rt) => { Object.keys(rt.prefs).forEach(k => delete rt.prefs[k]); rt.prefsDirty = true; }),
    Save: M_((at, n) => { nArgs(n, 0, 0, 'PlayerPrefs.Save'); return 'void'; }, (o, a, rt) => { rt.prefsSaved = true; }),
  };
  STATIC.SceneManager = {
    LoadScene: M_((at, n) => { nArgs(n, 1, 1, 'SceneManager.LoadScene'); if (at[0] !== 'string' && at[0] !== 'int') throw cErr('SceneManager.LoadScene potrzebuje nazwy sceny (string) albo numeru (int).', n.line, 'CS1503'); return 'void'; },
      (o, a, rt, n) => { if (a[0] !== rt.sceneName && a[0] !== 0) throw rErr('SceneLoadError', 'Scena „' + a[0] + '” nie istnieje w Build Settings. W tej lekcji jest tylko scena „' + rt.sceneName + '” (numer 0). Najpewniej: SceneManager.GetActiveScene().name', n.line); rt.pendingLoad = true; }),
    GetActiveScene: M_((at, n) => { nArgs(n, 0, 0, 'SceneManager.GetActiveScene'); return 'Scene'; }, (o, a, rt) => ({ scene: rt.sceneName })),
  };
  const enumStatic = (T) => { const o = {}; ENUMS[T].forEach(k => { o[k] = P_(T, () => en(T, k)); }); return o; };
  STATIC.KeyCode = enumStatic('KeyCode'); STATIC.ForceMode2D = enumStatic('ForceMode2D'); STATIC.RigidbodyType2D = enumStatic('RigidbodyType2D');
  STATIC.Application = { targetFrameRate: P_('int', (o, rt) => rt.targetFps || -1, (o, v, rt) => { rt.targetFps = v; }), isPlaying: P_('bool', () => true) };

  // --- instancje ---
  const TYPES = {};
  const vecInst = (d) => {
    const T = d === 2 ? 'Vector2' : 'Vector3';
    const o = {
      x: P_('float', (v) => v.x, 'field'), y: P_('float', (v) => v.y, 'field'),
      magnitude: P_('float', (v) => v.mag), sqrMagnitude: P_('float', (v) => v.mag * v.mag), normalized: P_(T, (v) => v.norm()),
      Normalize: M_((at, n) => { nArgs(n, 0, 0, 'Normalize'); n.mutates = true; return 'void'; }, (v) => v.norm()),
      ToString: M_((at, n) => { nArgs(n, 0, 1, 'ToString'); return 'string'; }, (v, a) => a.length ? '(' + [v.x, v.y].concat(d === 3 ? [v.z] : []).map(q => fmtN(q, a[0]) ?? ffloat(q)).join(', ') + ')' : str(v)),
      Set: M_((at, n) => { nArgs(n, d, d, 'Set'); n.mutates = true; return 'void'; }, (v, a) => new Vec(a[0], a[1], d === 3 ? a[2] : 0, d)),
    };
    if (d === 3) o.z = P_('float', (v) => v.z, 'field');
    return o;
  };
  TYPES.Vector2 = vecInst(2); TYPES.Vector3 = vecInst(3);
  TYPES.Quaternion = { eulerAngles: P_('Vector3', (q) => V3(q.ex, q.ey, q.ez)) };
  TYPES.Color = { r: P_('float', (c) => c.r, 'field'), g: P_('float', (c) => c.g, 'field'), b: P_('float', (c) => c.b, 'field'), a: P_('float', (c) => c.a, 'field') };
  TYPES.Scene = { name: P_('string', (s) => s.scene), buildIndex: P_('int', () => 0) };
  TYPES.string = {
    Length: P_('int', (s) => s.length),
    ToUpper: M_(sig([], 'string', 'ToUpper'), (s) => s.toUpperCase()), ToLower: M_(sig([], 'string', 'ToLower'), (s) => s.toLowerCase()),
    Contains: M_(sig(['string'], 'bool', 'Contains'), (s, a) => s.includes(a[0])), StartsWith: M_(sig(['string'], 'bool', 'StartsWith'), (s, a) => s.startsWith(a[0])),
    Trim: M_(sig([], 'string', 'Trim'), (s) => s.trim()), ToString: M_(sig([], 'string', 'ToString'), (s) => s),
    Replace: M_(sig(['string', 'string'], 'string', 'Replace'), (s, a) => s.split(a[0]).join(a[1])),
    Substring: M_((at, n) => { nArgs(n, 1, 2, 'Substring'); return 'string'; }, (s, a, rt, n) => { if (a[0] < 0 || a[0] > s.length || (a.length > 1 && a[0] + a[1] > s.length)) throw rErr('ArgumentOutOfRangeException', 'Substring wychodzi poza tekst (długość ' + s.length + ').', n.line); return a.length > 1 ? s.substr(a[0], a[1]) : s.slice(a[0]); }),
  };
  const numToStr = M_((at, n) => { nArgs(n, 0, 1, 'ToString'); return 'string'; }, (v, a, rt, n) => str(v, n.f.o.ty, a[0]));
  ['int', 'float', 'double', 'long'].forEach(t => { TYPES[t] = { ToString: numToStr, CompareTo: M_(sig([t], 'int', 'CompareTo'), (v, a) => Math.sign(v - a[0])) }; });
  TYPES.bool = { ToString: M_(sig([], 'string', 'ToString'), (v) => v ? 'True' : 'False') };
  TYPES.KeyCode = { ToString: M_(sig([], 'string', 'ToString'), (v) => v.key) };

  // GameObject / komponenty
  const goOf = (o, rt, n) => {
    if (o === null || o === undefined) throw rErr('NullReferenceException', 'Odwołanie do pustej wartości (null).', n.line);
    const g = o.isGO ? o : o.go;
    if (g.destroyed) throw rErr('MissingReferenceException', 'Obiekt „' + g.name + '” został zniszczony (Destroy), a skrypt nadal próbuje go użyć. Sprawdź wcześniej: if (obiekt != null)', n.line);
    return g;
  };
  const getComp = (g, T, rt) => {
    T = normT(T);
    if (T === 'Transform') return g.c('Transform');
    if (T === 'GameObject') return g;
    if (T === 'Rigidbody2D') return g.rb ? g.c('Rigidbody2D') : null;
    if (T === 'SpriteRenderer') return g.sr ? g.c('SpriteRenderer') : null;
    if (T === 'BoxCollider2D' || T === 'Collider2D') return g.col ? g.c('BoxCollider2D') : null;
    if (T === 'Text') return g.ui ? g.c('Text') : null;
    const s = g.scripts.find(x => x.cls.name === T); return s ? s.self : null;
  };
  const genSig = (name) => (at, n, ctx) => {
    if (!n.gen) throw cErr(name + ' potrzebuje typu w nawiasach ostrych, np. ' + name + '<Rigidbody2D>().', n.line, 'CS0411');
    nArgs(n, 0, 0, name + '<' + n.gen + '>');
    const T = normT(n.gen);
    if (!COMPS.includes(T) && T !== ctx.cls.name) throw cErr(HINT_T[T] ? 'Nie ma typu ' + T + ' — może chodziło o ' + HINT_T[T] + '?' : 'Nie znam komponentu ' + T + '.', n.line, 'CS0246');
    return T;
  };
  const common = {
    gameObject: P_('GameObject', (o, rt, n) => goOf(o, rt, n)),
    transform: P_('Transform', (o, rt, n) => goOf(o, rt, n).c('Transform')),
    name: P_('string', (o, rt, n) => goOf(o, rt, n).name, (o, v, rt, n) => { goOf(o, rt, n).name = v; }),
    tag: P_('string', (o, rt, n) => goOf(o, rt, n).tag, (o, v, rt, n) => { rt.checkTag(v, n); goOf(o, rt, n).tag = v; }),
    CompareTag: M_(sig(['string'], 'bool', 'CompareTag'), (o, a, rt, n) => { rt.checkTag(a[0], n); return goOf(o, rt, n).tag === a[0]; }),
    GetComponent: M_(genSig('GetComponent'), (o, a, rt, n) => getComp(goOf(o, rt, n), n.gen, rt)),
  };
  TYPES.GameObject = Object.assign({}, common, {
    gameObject: P_('GameObject', (o, rt, n) => goOf(o, rt, n)),
    activeSelf: P_('bool', (o, rt, n) => goOf(o, rt, n).active),
    activeInHierarchy: P_('bool', (o, rt, n) => goOf(o, rt, n).active),
    SetActive: M_(sig(['bool'], 'void', 'SetActive'), (o, a, rt, n) => { goOf(o, rt, n).active = a[0]; }),
  });
  const pos = (g) => g.pos;
  TYPES.Transform = Object.assign({}, common, {
    position: P_('Vector3', (o, rt, n) => pos(goOf(o, rt, n)), (o, v, rt, n) => { goOf(o, rt, n).pos = asV(v, 3); }),
    localPosition: P_('Vector3', (o, rt, n) => pos(goOf(o, rt, n)), (o, v, rt, n) => { goOf(o, rt, n).pos = asV(v, 3); }),
    localScale: P_('Vector3', (o, rt, n) => goOf(o, rt, n).scale, (o, v, rt, n) => { goOf(o, rt, n).scale = asV(v, 3); }),
    rotation: P_('Quaternion', (o, rt, n) => { const g = goOf(o, rt, n); return new Quat(0, 0, g.rot); }, (o, v, rt, n) => { goOf(o, rt, n).rot = v.ez; }),
    eulerAngles: P_('Vector3', (o, rt, n) => V3(0, 0, goOf(o, rt, n).rot), (o, v, rt, n) => { goOf(o, rt, n).rot = v.z; }),
    right: P_('Vector3', (o, rt, n) => { const r = goOf(o, rt, n).rot * Math.PI / 180; return V3(Math.cos(r), Math.sin(r), 0); }),
    up: P_('Vector3', (o, rt, n) => { const r = goOf(o, rt, n).rot * Math.PI / 180; return V3(-Math.sin(r), Math.cos(r), 0); }),
    Translate: M_((at, n) => { nArgs(n, 1, 3, 'Translate'); if (n.args.length === 1) { if (!isVec(at[0]) && at[0] !== 'any') throw cErr('Translate potrzebuje wektora, np. transform.Translate(Vector3.right * speed * Time.deltaTime).', n.line, 'CS1503'); } else at.forEach((t, i) => need(t, 'float', n, i, 'Translate')); return 'void'; },
      (o, a, rt, n) => { const g = goOf(o, rt, n); const d = a.length === 1 ? asV(a[0], 3) : V3(a[0], a[1], a[2] || 0); g.pos = g.pos.add(d); }),
    Rotate: M_((at, n) => { nArgs(n, 1, 3, 'Rotate'); return 'void'; }, (o, a, rt, n) => { const g = goOf(o, rt, n); g.rot += a.length === 1 ? a[0].z : (a[2] || 0); }),
    LookAt: M_((at, n) => { nArgs(n, 1, 1, 'LookAt'); return 'void'; }, () => { }),
  });
  TYPES.Rigidbody2D = Object.assign({}, common, {
    velocity: P_('Vector2', (o, rt, n) => goOf(o, rt, n).rb.vel, (o, v, rt, n) => { goOf(o, rt, n).rb.vel = asV(v, 2); }),
    linearVelocity: P_('Vector2', (o, rt, n) => goOf(o, rt, n).rb.vel, (o, v, rt, n) => { goOf(o, rt, n).rb.vel = asV(v, 2); }),
    gravityScale: P_('float', (o, rt, n) => goOf(o, rt, n).rb.gravity, (o, v, rt, n) => { goOf(o, rt, n).rb.gravity = v; }),
    position: P_('Vector2', (o, rt, n) => goOf(o, rt, n).pos.as(2)),
    bodyType: P_('RigidbodyType2D', (o, rt, n) => en('RigidbodyType2D', goOf(o, rt, n).rb.type), (o, v, rt, n) => { goOf(o, rt, n).rb.type = v.key; }),
    AddForce: M_((at, n) => { nArgs(n, 1, 2, 'AddForce'); vecArgs([at[0]], n, 'AddForce'); if (at[1] && at[1] !== 'ForceMode2D') throw cErr('Drugi argument AddForce to tryb, np. ForceMode2D.Impulse.', n.line, 'CS1503'); return 'void'; },
      (o, a, rt, n) => { const g = goOf(o, rt, n), m = g.rb.mass || 1; const f = asV(a[0], 2); g.rb.vel = g.rb.vel.add(a[1] && a[1].key === 'Impulse' ? f.mul(1 / m) : f.mul((rt.inFixed ? FIXED : rt.dt) / m)); }),
    MovePosition: M_((at, n) => { nArgs(n, 1, 1, 'MovePosition'); vecArgs(at, n, 'MovePosition'); return 'void'; }, (o, a, rt, n) => { const g = goOf(o, rt, n); g.pos = V3(a[0].x, a[0].y, g.pos.z); }),
  });
  TYPES.SpriteRenderer = Object.assign({}, common, {
    flipX: P_('bool', (o, rt, n) => goOf(o, rt, n).sr.flipX, (o, v, rt, n) => { goOf(o, rt, n).sr.flipX = v; }),
    flipY: P_('bool', (o, rt, n) => goOf(o, rt, n).sr.flipY, (o, v, rt, n) => { goOf(o, rt, n).sr.flipY = v; }),
    enabled: P_('bool', (o, rt, n) => goOf(o, rt, n).sr.enabled, (o, v, rt, n) => { goOf(o, rt, n).sr.enabled = v; }),
    color: P_('Color', (o, rt, n) => goOf(o, rt, n).sr.color, (o, v, rt, n) => { goOf(o, rt, n).sr.color = v; }),
  });
  TYPES.BoxCollider2D = Object.assign({}, common, {
    isTrigger: P_('bool', (o, rt, n) => goOf(o, rt, n).col.trigger, (o, v, rt, n) => { goOf(o, rt, n).col.trigger = v; }),
    enabled: P_('bool', (o, rt, n) => goOf(o, rt, n).col.enabled, (o, v, rt, n) => { goOf(o, rt, n).col.enabled = v; }),
    size: P_('Vector2', (o, rt, n) => V2(goOf(o, rt, n).col.w, goOf(o, rt, n).col.h)),
  });
  TYPES.Collider2D = TYPES.BoxCollider2D;
  TYPES.Text = Object.assign({}, common, {
    text: P_('string', (o, rt, n) => goOf(o, rt, n).ui.text, (o, v, rt, n) => { goOf(o, rt, n).ui.text = v === null ? '' : String(v); }),
    color: P_('Color', (o, rt, n) => goOf(o, rt, n).ui.color, (o, v, rt, n) => { goOf(o, rt, n).ui.color = v; }),
    fontSize: P_('int', (o, rt, n) => goOf(o, rt, n).ui.size, (o, v, rt, n) => { goOf(o, rt, n).ui.size = v; }),
    enabled: P_('bool', (o, rt, n) => goOf(o, rt, n).ui.enabled !== false, (o, v, rt, n) => { goOf(o, rt, n).ui.enabled = v; }),
  });
  TYPES.Collision2D = {
    gameObject: P_('GameObject', (o, rt, n) => goOf(o.other, rt, n)),
    transform: P_('Transform', (o, rt, n) => goOf(o.other, rt, n).c('Transform')),
    collider: P_('Collider2D', (o, rt, n) => goOf(o.other, rt, n).c('BoxCollider2D')),
    relativeVelocity: P_('Vector2', (o) => o.rel),
  };

  /* ======================= KOMPILATOR (sprawdzanie typów) ======================= */
  const MB_PROPS = { transform: 'Transform', gameObject: 'GameObject', name: 'string', tag: 'string', enabled: 'bool' };
  const UNITY_MSGS = { Awake: [], Start: [], Update: [], FixedUpdate: [], LateUpdate: [], OnDestroy: [], OnEnable: [], OnDisable: [],
    OnTriggerEnter2D: ['Collider2D'], OnTriggerExit2D: ['Collider2D'], OnTriggerStay2D: ['Collider2D'], OnCollisionEnter2D: ['Collision2D'], OnCollisionExit2D: ['Collision2D'], OnCollisionStay2D: ['Collision2D'] };
  const MSG_NAMES = Object.keys(UNITY_MSGS);
  const MB_METHODS = ['Destroy', 'Instantiate', 'Invoke', 'InvokeRepeating', 'CancelInvoke', 'IsInvoking', 'StartCoroutine', 'StopAllCoroutines', 'StopCoroutine', 'GetComponent', 'print', 'Debug', 'CompareTag'];

  function compile(src, opts) {
    opts = opts || {};
    const ast = parse(src);
    const cls = ast.cls, warns = [];
    const usesSystem = ast.usings.some(u => u.name === 'System');
    if (cls.base !== 'MonoBehaviour') throw cErr(cls.base ? 'Klasa dziedziczy po ' + cls.base + ', a skrypt na obiekcie musi dziedziczyć po MonoBehaviour: public class ' + cls.name + ' : MonoBehaviour' : 'Brakuje „: MonoBehaviour” po nazwie klasy. Bez tego Unity nie doda skryptu do obiektu.', cls.line, 'KP020');
    if (opts.fileName && cls.name !== opts.fileName) throw cErr('Nazwa klasy (' + cls.name + ') musi być taka sama jak nazwa pliku (' + opts.fileName + '.cs). Inaczej Unity nie doda skryptu do obiektu: „The script class cannot be found”.', cls.line, 'KP021');
    const fields = {}, methods = {};
    cls.fields.forEach(f => {
      f.type = normT(f.type);
      if (fields[f.name]) throw cErr('Pole „' + f.name + '” jest zadeklarowane dwa razy.', f.line, 'CS0102');
      checkType(f.type, f.line);
      if (f.type === 'var') throw cErr('Słowa var nie można użyć dla pola klasy — podaj typ, np. int, float.', f.line, 'CS0825');
      fields[f.name] = f;
    });
    cls.methods.forEach(m => {
      m.ret = normT(m.ret); m.params.forEach(p => { p.type = normT(p.type); checkType(p.type, p.line); });
      if (methods[m.name]) throw cErr('Funkcja „' + m.name + '” jest zadeklarowana dwa razy.', m.line, 'CS0111');
      if (fields[m.name]) throw cErr('„' + m.name + '” to już nazwa pola — funkcja musi mieć inną nazwę.', m.line, 'CS0102');
      checkType(m.ret, m.line);
      methods[m.name] = m;
      const lm = MSG_NAMES.find(x => x.toLowerCase() === m.name.toLowerCase());
      if (lm && lm !== m.name) warns.push({ msg: 'Funkcja ' + m.name + '() nigdy się nie uruchomi — Unity szuka nazwy ' + lm + '() (wielkość liter ma znaczenie).', line: m.line });
      if (['OnTriggerEnter', 'OnTriggerExit', 'OnCollisionEnter', 'OnCollisionExit', 'OnTriggerStay', 'OnCollisionStay'].includes(m.name)) warns.push({ msg: m.name + '() to wersja dla gier 3D. W grze 2D użyj ' + m.name + '2D(' + (m.name.includes('Trigger') ? 'Collider2D' : 'Collision2D') + ' …).', line: m.line });
      if (UNITY_MSGS[m.name] && UNITY_MSGS[m.name].length) {
        const want = UNITY_MSGS[m.name][0];
        if (m.params.length !== 1 || m.params[0].type !== want) throw cErr(m.name + ' musi mieć parametr typu ' + want + ', np. void ' + m.name + '(' + want + ' ' + (want === 'Collider2D' ? 'other' : 'collision') + ').', m.line, 'KP022');
      }
      if (UNITY_MSGS[m.name] && !UNITY_MSGS[m.name].length && m.params.length) throw cErr(m.name + '() nie może mieć parametrów.', m.line, 'KP022');
      if (UNITY_MSGS[m.name] && m.ret !== 'void' && !(m.name === 'Start' && m.ret === 'IEnumerator')) throw cErr(m.name + ' musi mieć typ void: void ' + m.name + '()', m.line, 'KP022');
    });
    function checkType(t, line) {
      if (!t) return;
      if (isArr(t)) return checkType(elemOf(t), line);
      if (isList(t)) return checkType(elemOf(t), line);
      if (/^List$/.test(t)) throw cErr('List potrzebuje typu elementów, np. List<int>.', line, 'CS0305');
      if (BASIC.has(t) || t === cls.name) return;
      if (/^(Dictionary|HashSet|Queue|Stack)</.test(t)) throw cErr('W tym kursie używamy tablic i List<T> — ' + t.split('<')[0] + ' nie jest obsługiwany.', line, 'KP004');
      const s = suggest(t, [...BASIC]);
      throw cErr('Nie ma typu „' + t + '”.' + (HINT_T[t] ? ' Może chodziło o ' + HINT_T[t] + '?' : s ? ' Może chodziło o ' + s + '?' : ''), line, 'CS0246');
    }
    const ctx = { cls, fields, methods, warns, usesSystem };
    // pola
    cls.fields.forEach(f => {
      if (f.isConst && !f.init) throw cErr('Stała (const) musi mieć wartość: const ' + f.type + ' ' + f.name + ' = …;', f.line, 'CS0145');
      if (f.init) {
        const sc = new Scope(ctx, null, { isStatic: f.isStatic, field: true });
        typeInit(f.init, f.type, sc, f.line, 'pole ' + f.name);
        f.slots = sc.max;
      }
      f.serial = !f.isStatic && (f.isPublic || f.attrs.some(a => a.name === 'SerializeField'));
      const hd = f.attrs.find(a => a.name === 'Header'); if (hd && hd.args[0]) f.header = hd.args[0].v;
      const rg = f.attrs.find(a => a.name === 'Range'); if (rg && rg.args.length === 2) f.range = rg.args.map(a => a.k === 'Unary' ? -a.e.v : a.v);
    });
    // metody
    cls.methods.forEach(m => { m.isCoro = m.ret === 'IEnumerator'; });
    cls.methods.forEach(m => {
      const sc = new Scope(ctx, null, { method: m, isStatic: m.isStatic });
      m.params.forEach(p => { p.slot = sc.decl(p.name, p.type, p.line); });
      m.isCoro = m.ret === 'IEnumerator';
      ctx.method = m;
      stmtT(m.body, sc);
      m.slots = sc.max;
      if (m.ret !== 'void' && !m.isCoro && !returns(m.body)) throw cErr('Funkcja ' + m.name + ' ma zwracać ' + m.ret + ', ale nie każda droga kończy się return.', m.endLine || m.line, 'CS0161');
      if (m.isCoro && !m.hasYield) throw cErr('Korutyna ' + m.name + '() (IEnumerator) musi mieć choć jedno yield return, np. yield return new WaitForSeconds(1f);', m.line, 'CS0161');
    });
    return { ast, cls, fields, methods, warns, src };
  }
  function returns(s) {
    if (!s) return false;
    switch (s.k) {
      case 'Return': return true;
      case 'Block': return s.body.some(returns);
      case 'If': return !!s.b && returns(s.a) && returns(s.b);
      case 'While': return s.c.k === 'Bool' && s.c.v;
      case 'For': return !s.c;
    }
    return false;
  }
  class Scope {
    constructor(ctx, parent, o) { this.ctx = ctx; this.parent = parent; this.vars = new Map(); this.o = o || (parent && parent.o) || {}; this.root = parent ? parent.root : this; if (!parent) { this.max = 0; this.n = 0; } this.base = parent ? parent.root.n : 0; this.loop = parent ? parent.loop : 0; }
    child(loop) { const s = new Scope(this.ctx, this, this.o); s.loop = this.loop + (loop ? 1 : 0); return s; }
    find(n) { for (let s = this; s; s = s.parent) if (s.vars.has(n)) return s.vars.get(n); return null; }
    decl(n, t, line) {
      if (this.find(n)) throw cErr('Zmienna „' + n + '” już istnieje w tym miejscu — wybierz inną nazwę.', line, 'CS0128');
      const r = this.root, slot = r.n++; r.max = Math.max(r.max, r.n);
      const v = { slot, t, n }; this.vars.set(n, v); return slot;
    }
    close() { this.root.n -= this.vars.size; }
  }
  function typeInit(init, t, sc, line, what) {
    if (init.k === 'ArrInit') {
      if (!isArr(t) && !isList(t)) throw cErr('Klamry { … } można użyć tylko dla tablicy, np. int[] liczby = { 1, 2, 3 };', line, 'CS0622');
      const et = elemOf(t); init.et = et; init.ty = t; init.isList = isList(t);
      init.items.forEach(it => { const it2 = exprT(it, sc); if (!assignable(it2, et)) throw convErr(it2, et, it, it.line, 'element tablicy'); });
      return t;
    }
    const vt = exprT(init, sc);
    if (t === 'var') return vt;
    if (!assignable(vt, t)) throw convErr(vt, t, init, line, what);
    return t;
  }
  function stmtT(s, sc) {
    const ctx = sc.ctx;
    switch (s.k) {
      case 'Block': { const c = sc.child(); s.body.forEach(x => stmtT(x, c)); c.close(); return; }
      case 'Empty': case 'Break': case 'Continue':
        if ((s.k === 'Break' || s.k === 'Continue') && !sc.loop) throw cErr(s.k.toLowerCase() + ' może być tylko w pętli.', s.line, 'CS0139');
        return;
      case 'Local':
        s.type = normT(s.type);
        s.decls.forEach(d => {
          if (s.type === 'var' && !d.init) throw cErr('Zmienna var musi mieć od razu wartość, np. var x = 5;', d.line, 'CS0818');
          if (s.type !== 'var') checkTypeIn(ctx, s.type, d.line);
          const t = d.init ? typeInit(d.init, s.type, sc, d.line, 'zmienna ' + d.name) : s.type;
          if (t === 'void') throw cErr('Ta funkcja nic nie zwraca (void), więc nie ma czego zapisać do zmiennej.', d.line, 'CS0815');
          if (t === 'null' && s.type === 'var') throw cErr('var x = null — kompilator nie wie, jakiego typu ma być zmienna. Podaj typ.', d.line, 'CS0815');
          d.t = t; d.slot = sc.decl(d.name, t, d.line);
        });
        return;
      case 'Expr': exprT(s.e, sc, true); return;
      case 'If': condT(s.c, sc, 'if'); stmtT(s.a, sc.child()); if (s.b) stmtT(s.b, sc.child()); return;
      case 'While': condT(s.c, sc, 'while'); { const c = sc.child(true); stmtT(s.body, c); c.close(); } return;
      case 'DoWhile': { const c = sc.child(true); stmtT(s.body, c); c.close(); } condT(s.c, sc, 'while'); return;
      case 'For': {
        const c = sc.child(true);
        s.init.forEach(x => stmtT(x, c));
        if (s.c) condT(s.c, c, 'for');
        s.it.forEach(x => exprT(x.e, c, true));
        stmtT(s.body, c); c.close(); return;
      }
      case 'Foreach': {
        const ct = exprT(s.e, sc);
        if (!isArr(ct) && !isList(ct) && ct !== 'any' && ct !== 'string') throw cErr('foreach działa na tablicach i listach, a „' + ct + '” nią nie jest.', s.line, 'CS1579');
        const et = ct === 'string' ? 'char' : elemOf(ct);
        s.type = normT(s.type);
        const t = s.type === 'var' ? et : s.type;
        if (s.type !== 'var' && !assignable(et, t) && et !== 'any') throw convErr(et, t, null, s.line, 'zmienna pętli');
        const c = sc.child(true); s.slot = c.decl(s.name, t, s.line); s.vt = t; c.vars.get(s.name).ro = true;
        stmtT(s.body, c); c.close(); return;
      }
      case 'Return': {
        const m = ctx.method;
        if (m.isCoro) throw cErr('W korutynie (IEnumerator) zamiast return piszemy yield return … albo yield break;', s.line, 'CS1622');
        if (m.ret === 'void') { if (s.e) throw cErr('Funkcja void nie zwraca wartości — napisz samo return;', s.line, 'CS0127'); return; }
        if (!s.e) throw cErr('Funkcja ' + m.name + ' musi zwrócić wartość typu ' + m.ret + '.', s.line, 'CS0126');
        const t = exprT(s.e, sc); if (!assignable(t, m.ret)) throw convErr(t, m.ret, s.e, s.line, 'wynik funkcji');
        return;
      }
      case 'Yield': case 'YieldBreak': {
        const m = ctx.method;
        if (!m.isCoro) throw cErr('yield działa tylko w korutynie — funkcja musi mieć typ IEnumerator: IEnumerator ' + m.name + '()', s.line, 'CS1624');
        m.hasYield = true;
        if (s.e) { const t = exprT(s.e, sc); if (isNum(t)) s.nextFrame = true; }
        return;
      }
    }
  }
  function checkTypeIn(ctx, t, line) {
    if (isArr(t) || isList(t)) return checkTypeIn(ctx, elemOf(t), line);
    if (BASIC.has(t) || t === ctx.cls.name) return;
    const s = suggest(t, [...BASIC]);
    throw cErr('Nie ma typu „' + t + '”.' + (HINT_T[t] ? ' Może chodziło o ' + HINT_T[t] + '?' : s ? ' Może chodziło o ' + s + '?' : ''), line, 'CS0246');
  }
  function condT(c, sc, what) {
    const t = exprT(c, sc);
    if (t !== 'bool' && t !== 'any') {
      if (c.k === 'Assign') throw cErr('W warunku ' + what + ' jest przypisanie =. Do porównania użyj ==.', c.line, 'CS0029');
      if (isRef(t) && t !== 'string') throw cErr('Warunek ' + what + ' musi być true/false. W C# nie piszemy if (obiekt) — napisz if (obiekt != null).', c.line, 'CS0029');
      throw cErr('Warunek ' + what + ' musi być typu bool (true/false), a jest ' + t + '. Porównaj wartość, np. (x > 0).', c.line, 'CS0029');
    }
  }
  const isVarExpr = (e) => e.k === 'Name' && (e.ref === 'local' || e.ref === 'field') || (e.k === 'Member' && e.o.k === 'This' && e.ref === 'field') || e.k === 'Index';
  function lvalT(e, sc, val) {
    // zwraca typ celu przypisania i oznacza węzeł
    if (e.k === 'Paren') return lvalT(e.e, sc, val);
    const t = exprT(e, sc);
    if (e.k === 'Name') {
      if (e.ref === 'local') { const v = sc.find(e.n); if (v && v.ro) throw cErr('Zmiennej pętli foreach („' + e.n + '”) nie można zmieniać.', e.line, 'CS1656'); return t; }
      if (e.ref === 'field') { if (e.f.isConst) throw cErr('„' + e.n + '” to stała (const) — nie można jej zmienić.', e.line, 'CS0131'); return t; }
      if (e.ref === 'mb') { if (e.n === 'transform' || e.n === 'gameObject') throw cErr('Nie można podmienić ' + e.n + ' — zmieniaj jego pola, np. transform.position = …', e.line, 'CS0200'); return t; }
      throw cErr('Do „' + e.n + '” nie można przypisać wartości.', e.line, 'CS0131');
    }
    if (e.k === 'Index') { if (e.isStr) throw cErr('Znaków w tekście nie można podmieniać.', e.line, 'CS0200'); return t; }
    if (e.k === 'Member') {
      if (e.ref === 'field') return t;
      if (e.vfield) {
        if (!isVarExpr(e.o)) {
          const what = exprLabel(e.o);
          throw cErr('Nie można zmienić samego ' + what + '.' + e.n + ', bo ' + what + ' to ' + e.o.ty + ' — typ wartościowy (kopia). Zrób tak: ' + e.o.ty + ' p = ' + what + '; p.' + e.n + ' = …; ' + what + ' = p;  albo przypisz cały nowy wektor: ' + what + ' = new ' + e.o.ty + '(…);', e.line, 'CS1612');
        }
        lvalT(e.o, sc); return t;
      }
      if (!e.prop || !e.prop.set) throw cErr('„' + e.n + '” można tylko odczytać, nie da się go ustawić.', e.line, 'CS0200');
      return t;
    }
    throw cErr('Lewa strona przypisania musi być zmienną lub polem.', e.line, 'CS0131');
  }
  function exprLabel(e) { if (e.k === 'Name') return e.n; if (e.k === 'Member') return exprLabel(e.o) + '.' + e.n; if (e.k === 'This') return 'this'; if (e.k === 'Call') return exprLabel(e.f) + '()'; return 'wyrażenie'; }
  function exprT(e, sc, isStmt) {
    const t = exprT0(e, sc, isStmt);
    e.ty = t; return t;
  }
  function binNum(a, b) { return NUM[a] >= NUM[b] ? a : b; }
  function exprT0(e, sc, isStmt) {
    const ctx = sc.ctx;
    switch (e.k) {
      case 'Num': return e.ty;
      case 'Str': return 'string';
      case 'Bool': return 'bool';
      case 'Null': return 'null';
      case 'Paren': return exprT(e.e, sc);
      case 'This': if (sc.o.isStatic) throw cErr('W funkcji static nie ma this.', e.line, 'CS0026'); return ctx.cls.name;
      case 'IStr': e.parts.forEach(p => { if (typeof p !== 'string') { const t = exprT(p.e, sc); if (t === 'void') throw cErr('W {…} jest funkcja, która nic nie zwraca.', e.line, 'CS0029'); } }); return 'string';
      case 'Name': {
        const v = sc.find(e.n);
        if (v) { e.ref = 'local'; e.slot = v.slot; return v.t; }
        const f = ctx.fields[e.n];
        if (f) {
          if (sc.o.isStatic && !f.isStatic) throw cErr('Funkcja static nie widzi zwykłych pól (' + e.n + ').', e.line, 'CS0120');
          if (sc.o.field && !f.isStatic && !sc.o.isStatic) throw cErr('Wartość pola nie może zależeć od innego pola (' + e.n + '). Ustaw ją w Start().', e.line, 'CS0236');
          e.ref = 'field'; e.f = f; return f.type;
        }
        if (MB_PROPS[e.n] && sc.o.field) throw cErr('Pole nie może od razu korzystać z ' + e.n + ' — ustaw je w Start().', e.line, 'CS0236');
        if (MB_PROPS[e.n]) { if (sc.o.isStatic) throw cErr('W funkcji static nie ma ' + e.n + '.', e.line, 'CS0120'); e.ref = 'mb'; return MB_PROPS[e.n]; }
        if (STATIC[e.n] || ['UnityEngine'].includes(e.n)) { e.ref = 'static'; return 'static:' + e.n; }
        if (ctx.methods[e.n]) throw cErr('„' + e.n + '” to funkcja — wywołaj ją z nawiasami: ' + e.n + '()', e.line, 'CS0428');
        if (e.n === 'Random' && ctx.usesSystem) throw cErr('„Random” jest niejednoznaczne: jest i w UnityEngine, i w System. Usuń „using System;” albo napisz UnityEngine.Random.', e.line, 'CS0104');
        const pool = [...Object.keys(ctx.fields), ...Object.keys(MB_PROPS), ...Object.keys(STATIC), ...Object.keys(ctx.methods)];
        for (let s2 = sc; s2; s2 = s2.parent) s2.vars.forEach((_, k) => pool.push(k));
        const s = suggest(e.n, pool);
        if (BASIC.has(e.n)) throw cErr('„' + e.n + '” to nazwa typu, a tu potrzebna jest wartość.', e.line, 'CS0119');
        throw cErr('Nie ma nazwy „' + e.n + '” w tym miejscu.' + (s ? ' Może chodziło o ' + s + '?' : ' Zadeklaruj zmienną, zanim jej użyjesz (np. int ' + e.n + ' = 0;), albo sprawdź pisownię.'), e.line, 'CS0103');
      }
      case 'Member': return memberT(e, sc);
      case 'Index': {
        const ot = exprT(e.o, sc), it = exprT(e.i, sc);
        if (it !== 'int' && it !== 'any') throw cErr('Numer elementu (indeks) musi być typu int, a jest ' + it + '.', e.line, 'CS0029');
        if (ot === 'string') { e.isStr = true; return 'char'; }
        if (!isArr(ot) && !isList(ot) && ot !== 'any') throw cErr('Nawiasów [ ] można używać tylko z tablicą lub listą.', e.line, 'CS0021');
        return elemOf(ot);
      }
      case 'Call': return callT(e, sc, isStmt);
      case 'New': return newT(e, sc);
      case 'NewArr': {
        const et = normT(e.et); checkTypeIn(ctx, et, e.line); e.et = et;
        if (e.size) { const st = exprT(e.size, sc); if (st !== 'int' && st !== 'any') throw cErr('Rozmiar tablicy musi być liczbą całkowitą (int).', e.line, 'CS0029'); }
        if (e.init) typeInit(e.init, et + '[]', sc, e.line, 'tablica');
        return et + '[]';
      }
      case 'ArrInit': throw cErr('Klamry { … } bez new można użyć tylko przy deklaracji tablicy. Tu napisz new int[] { … }.', e.line, 'CS1525');
      case 'Cast': {
        const t = exprT(e.e, sc), to = normT(e.type); e.type = to;
        if (NUM[to] && (isNum(t) || t === 'char' || t === 'any')) return to;
        if (to === 'string') { if (t !== 'string' && t !== 'null' && t !== 'any') throw cErr('Nie można rzutować ' + t + ' na string — użyj .ToString().', e.line, 'CS0030'); return 'string'; }
        if (isVec(to) && (isVec(t) || t === 'any')) return to;
        if (to === t || t === 'any') return to;
        throw cErr('Nie można zamienić (rzutować) ' + t + ' na ' + to + '.', e.line, 'CS0030');
      }
      case 'Unary': {
        const t = exprT(e.e, sc);
        if (e.op === '!') { if (t !== 'bool' && t !== 'any') throw cErr('Operator ! działa tylko na bool (true/false), a tu jest ' + t + '.', e.line, 'CS0023'); return 'bool'; }
        if (isNum(t) || isVec(t) || t === 'any') return t;
        throw cErr('Operator ' + e.op + ' nie działa dla typu ' + t + '.', e.line, 'CS0023');
      }
      case 'Pre': case 'Post': {
        const t = lvalT(e.e, sc);
        if (!isNum(t) && t !== 'any') throw cErr(e.op + ' działa tylko na liczbach, a „' + exprLabel(e.e) + '” jest typu ' + t + '.', e.line, 'CS0023');
        return t;
      }
      case 'Bin': return binT(e, sc);
      case 'Tern': {
        condT(e.c, sc, '?:'); const a = exprT(e.a, sc), b = exprT(e.b, sc);
        if (a === b) return a; if (assignable(a, b)) return b; if (assignable(b, a)) return a;
        throw cErr('Obie strony ? : muszą mieć ten sam typ (' + a + ' i ' + b + ').', e.line, 'CS0173');
      }
      case 'Assign': {
        const tt = lvalT(e.t, sc);
        if (e.op === '=') {
          const vt = e.v.k === 'ArrInit' ? typeInit(e.v, tt, sc, e.line) : exprT(e.v, sc);
          if (!assignable(vt, tt)) throw convErr(vt, tt, e.v, e.line, '„' + exprLabel(e.t) + '”');
          return tt;
        }
        const vt = exprT(e.v, sc), op = e.op[0];
        if (tt === 'string' && op === '+') { if (vt === 'void') throw convErr('void', 'string', e.v, e.line); return tt; }
        if (isVec(tt)) {
          if ((op === '+' || op === '-')) { if (!isVec(vt) && vt !== 'any') throw cErr('Do wektora można dodać tylko wektor, a tu jest ' + vt + '.', e.line, 'CS0019'); if (isVec(vt) && vt !== tt) throw cErr('Nie można dodać ' + vt + ' do ' + tt + ' — C# nie wie, czy wynik ma być 2D czy 3D (błąd „ambiguous”). Zamień jeden z nich, np. (Vector3)kierunek.', e.line, 'CS0034'); return tt; }
          if (op === '*' || op === '/') { if (!assignable(vt, 'float')) throw convErr(vt, 'float', e.v, e.line, 'mnożnik'); return tt; }
        }
        if (!isNum(tt) && tt !== 'any') throw cErr('Operator ' + e.op + ' nie działa dla typu ' + tt + '.', e.line, 'CS0019');
        if (!isNum(vt) && vt !== 'any') throw cErr('Operator ' + e.op + ' potrzebuje liczby po prawej, a jest ' + vt + '.', e.line, 'CS0019');
        if (!assignable(vt, tt)) throw convErr(vt, tt, e.v, e.line, '„' + exprLabel(e.t) + '”');
        e.intOp = tt === 'int' || tt === 'long';
        return tt;
      }
    }
    throw cErr('Nieobsługiwane wyrażenie.', e.line, 'KP004');
  }
  function binT(e, sc) {
    const a = exprT(e.l, sc), b = exprT(e.r, sc), op = e.op;
    const bad = () => cErr('Operatora ' + op + ' nie można użyć dla ' + a + ' i ' + b + '.' + ((a === 'double' || b === 'double') && (isVec(a) || isVec(b)) ? ' Liczba bez f to double — dopisz f, np. 2f.' : ''), e.line, 'CS0019');
    if (a === 'void' || b === 'void') throw cErr('Funkcja void nic nie zwraca — nie można jej użyć w działaniu.', e.line, 'CS0019');
    if (op === '&&' || op === '||') { if ((a !== 'bool' && a !== 'any') || (b !== 'bool' && b !== 'any')) throw cErr(op + ' łączy warunki true/false — po obu stronach musi być bool (porównanie), a jest ' + a + ' i ' + b + '.', e.line, 'CS0019'); return 'bool'; }
    if (op === '==' || op === '!=') {
      if (a === b || a === 'any' || b === 'any' || (isNum(a) && isNum(b)) || (a === 'null' && isRef(b)) || (b === 'null' && isRef(a)) || (isVec(a) && isVec(b)) || (COMPS.includes(a) && COMPS.includes(b)) || (a === 'char' && b === 'char')) {
        e.vecEq = isVec(a); return 'bool';
      }
      if (a === 'null' || b === 'null') throw cErr((a === 'null' ? b : a) + ' to typ wartościowy — nigdy nie jest null.', e.line, 'CS0019');
      if (a === 'string' && b === 'char' || a === 'char' && b === 'string') throw cErr('Porównujesz tekst "…" ze znakiem \'…\'. Użyj cudzysłowów w obu.', e.line, 'CS0019');
      throw cErr('Nie można porównać ' + a + ' z ' + b + '.' + (a === 'string' || b === 'string' ? ' Liczba w cudzysłowie to tekst.' : ''), e.line, 'CS0019');
    }
    if (['<', '>', '<=', '>='].includes(op)) { if ((isNum(a) || a === 'any' || a === 'char') && (isNum(b) || b === 'any' || b === 'char')) return 'bool'; throw cErr('Porównanie ' + op + ' działa tylko na liczbach (tu: ' + a + ' i ' + b + ').' + (isVec(a) ? ' Dla wektora porównaj długość: v.magnitude.' : ''), e.line, 'CS0019'); }
    if (op === '+' && (a === 'string' || b === 'string')) return 'string';
    if (a === 'any' || b === 'any') return isVec(a) ? a : isVec(b) ? b : 'any';
    if (isNum(a) && isNum(b)) { const r = binNum(a, b); if (op === '/' && (r === 'int' || r === 'long')) e.intDiv = true; if (op === '%' && (r === 'int' || r === 'long')) e.intMod = true; e.num = true; return r; }
    if (a === 'char' && b === 'char' && op === '+') throw cErr('Dodawanie dwóch znaków \'…\' daje liczbę. Użyj tekstu w cudzysłowie.', e.line, 'CS0019');
    if (isVec(a) && isVec(b)) {
      if (op !== '+' && op !== '-') throw cErr('Wektorów nie można ' + (op === '*' ? 'mnożyć' : 'dzielić') + ' przez siebie. Pomnóż wektor przez liczbę, np. kierunek * speed.', e.line, 'CS0019');
      if (a !== b) throw cErr('Nie można połączyć ' + a + ' i ' + b + ' operatorem ' + op + ' — C# nie wie, czy wynik ma być 2D czy 3D (błąd „ambiguous”). Zamień jeden z nich, np. (Vector3)kierunek albo użyj w obu Vector3.', e.line, 'CS0034');
      e.vec = op; return a;
    }
    if (isVec(a) && isNum(b) && (op === '*' || op === '/')) { if (b === 'double') throw cErr('Wektora nie można mnożyć przez double. Dopisz f do liczby' + (e.r.k === 'Num' ? ': ' + e.r.raw + 'f' : '') + '.', e.line, 'CS0019'); e.vec = op; return a; }
    if (isNum(a) && isVec(b) && op === '*') { if (a === 'double') throw cErr('Wektora nie można mnożyć przez double. Dopisz f do liczby' + (e.l.k === 'Num' ? ': ' + e.l.raw + 'f' : '') + '.', e.line, 'CS0019'); e.vec = 'k*'; return b; }
    if (a === 'Color' && b === 'Color' || a === 'Color' && isNum(b)) { e.col = op; return 'Color'; }
    if (a === 'bool' || b === 'bool') throw cErr('Nie można liczyć na wartościach bool (true/false).', e.line, 'CS0019');
    if (op === '-' && (a === 'string' || b === 'string')) throw cErr('Tekstu nie można odejmować — tylko łączyć znakiem +.', e.line, 'CS0019');
    throw bad();
  }
  function findMember(table, n, e, kind, typeName) {
    const m = table[n];
    if (m) return m;
    const keys = Object.keys(table);
    const s = suggest(n, keys);
    if (kind === 'static') throw cErr('„' + typeName + '” nie ma „' + n + '”.' + (s ? ' Może chodziło o ' + typeName + '.' + s + '?' : ''), e.line, 'CS0117');
    let extra = '';
    if (typeName === 'GameObject' && ['position', 'velocity', 'flipX', 'text', 'Translate'].includes(n)) extra = ' To pole komponentu — np. obiekt.transform.position albo obiekt.GetComponent<…>().';
    if (typeName === 'Collider2D' && n === 'velocity') extra = ' Użyj other.GetComponent<Rigidbody2D>().velocity.';
    if (COMPS.includes(typeName) && ['SetActive', 'activeSelf'].includes(n)) extra = ' Ta funkcja jest w GameObject — dopisz .gameObject.';
    if (typeName === 'Collision2D' && n === 'tag') extra = ' Napisz collision.gameObject.tag albo collision.gameObject.CompareTag("…").';
    if (typeName === 'Collision2D' && n === 'CompareTag') extra = ' Napisz collision.gameObject.CompareTag("…").';
    if (isVec(typeName) && n === 'length') extra = ' Długość wektora to magnitude.';
    if (isArr(typeName) && n === 'Count') extra = ' Tablica ma Length, a Count ma lista.';
    if (isList(typeName) && n === 'Length') extra = ' Lista ma Count, a Length ma tablica.';
    throw cErr('Typ ' + typeName + ' nie ma „' + n + '”.' + (s ? ' Może chodziło o ' + s + '?' : '') + extra, e.line, 'CS1061');
  }
  function instTable(t) {
    if (isArr(t)) return { Length: P_('int', (a) => a.length) };
    if (isList(t)) {
      const et = elemOf(t);
      return {
        Count: P_('int', (l) => l.a.length),
        Add: M_(sig([et], 'void', 'Add'), (l, a) => { l.a.push(a[0]); l.v++; }),
        Remove: M_(sig([et], 'bool', 'Remove'), (l, a) => { const i = l.a.findIndex(x => eqv(x, a[0])); if (i < 0) return false; l.a.splice(i, 1); l.v++; return true; }),
        RemoveAt: M_(sig(['int'], 'void', 'RemoveAt'), (l, a, rt, n) => { if (a[0] < 0 || a[0] >= l.a.length) throw rErr('ArgumentOutOfRangeException', 'RemoveAt(' + a[0] + '): lista ma ' + l.a.length + ' elementów (numery 0–' + (l.a.length - 1) + ').', n.line); l.a.splice(a[0], 1); l.v++; }),
        Contains: M_(sig([et], 'bool', 'Contains'), (l, a) => l.a.some(x => eqv(x, a[0]))),
        IndexOf: M_(sig([et], 'int', 'IndexOf'), (l, a) => l.a.findIndex(x => eqv(x, a[0]))),
        Insert: M_(sig(['int', et], 'void', 'Insert'), (l, a) => { l.a.splice(a[0], 0, a[1]); l.v++; }),
        Clear: M_(sig([], 'void', 'Clear'), (l) => { l.a.length = 0; l.v++; }),
      };
    }
    return TYPES[t];
  }
  function memberT(e, sc) {
    const ctx = sc.ctx;
    if (e.o.k === 'Name' && e.o.n === 'UnityEngine') { e.o = { k: 'Name', n: e.n, line: e.line }; return exprT(e.o, sc); }
    if (e.o.k === 'This') {
      exprT(e.o, sc);
      const f = ctx.fields[e.n];
      if (f) { e.ref = 'field'; e.f = f; return f.type; }
      if (MB_PROPS[e.n]) { e.k = 'Name'; e.ref = 'mb'; delete e.o; return MB_PROPS[e.n]; }
      throw cErr('Klasa ' + ctx.cls.name + ' nie ma pola „' + e.n + '”.', e.line, 'CS1061');
    }
    const ot = exprT(e.o, sc);
    if (typeof ot === 'string' && ot.startsWith('static:')) {
      const cn = ot.slice(7);
      if (cn === 'Random' && ctx.usesSystem && !(e.o.qual)) throw cErr('„Random” jest niejednoznaczne: jest i w UnityEngine, i w System. Usuń „using System;” albo napisz UnityEngine.Random.' + e.n + '.', e.line, 'CS0104');
      const m = findMember(STATIC[cn], e.n, e, 'static', cn);
      if (m.sig) throw cErr(cn + '.' + e.n + ' to funkcja — dopisz nawiasy: ' + cn + '.' + e.n + '(…)', e.line, 'CS0428');
      e.prop = m; e.st = cn; return m.t;
    }
    if (ot === 'any') { e.dyn = true; return 'any'; }
    if (ot === 'null') throw cErr('null nie ma pól.', e.line, 'CS0023');
    if (ot === ctx.cls.name) { const f = ctx.fields[e.n]; if (f) { e.ref = 'ofield'; e.f = f; return f.type; } }
    const tb = instTable(ot);
    if (!tb) throw cErr('Typ ' + ot + ' nie ma pola „' + e.n + '”.', e.line, 'CS1061');
    const m = findMember(tb, e.n, e, 'inst', ot);
    if (m.sig) throw cErr('„' + e.n + '” to funkcja — dopisz nawiasy: ' + e.n + '()', e.line, 'CS0428');
    e.prop = m; if (m.set === 'field') e.vfield = true;
    return m.t;
  }
  function argsT(e, sc) { return e.args.map(a => exprT(a, sc)); }
  function callT(e, sc, isStmt) {
    const ctx = sc.ctx, f = e.f;
    if (f.k === 'Name') {
      const um = ctx.methods[f.n];
      const at = argsT(e, sc);
      if (um) {
        if (sc.o.isStatic && !um.isStatic) throw cErr('Funkcja static nie może wywołać zwykłej funkcji ' + f.n + '().', e.line, 'CS0120');
        if (at.length !== um.params.length) throw cErr('Funkcja ' + f.n + '() przyjmuje ' + um.params.length + ' argument(y), a podano ' + at.length + '.', e.line, 'CS1501');
        um.params.forEach((p, i) => { if (!assignable(at[i], p.type)) throw convErr(at[i], p.type, e.args[i], e.line, 'parametr ' + p.name); });
        e.um = um;
        if (um.isCoro && isStmt) ctx.warns.push({ msg: 'Wywołanie ' + f.n + '() bez StartCoroutine nic nie zrobi — korutynę uruchamia się tak: StartCoroutine(' + f.n + '());', line: e.line });
        return um.isCoro ? 'IEnumerator' : um.ret;
      }
      const mb = MB_CALLS[f.n];
      if (mb) { e.mb = mb; if (sc.o.isStatic && f.n !== 'Destroy' && f.n !== 'Instantiate' && f.n !== 'print') throw cErr(f.n + ' nie działa w funkcji static.', e.line, 'CS0120'); return mb.sig(at, e, ctx); }
      const low = Object.keys(ctx.methods).concat(Object.keys(MB_CALLS));
      const s = suggest(f.n, low);
      if (ctx.fields[f.n] || sc.find(f.n)) throw cErr('„' + f.n + '” to zmienna, nie funkcja — nie można jej wywołać z ().', e.line, 'CS1955');
      if (STATIC[f.n]) throw cErr(f.n + ' to klasa — wywołaj jej funkcję, np. ' + f.n + '.' + Object.keys(STATIC[f.n])[0] + '(…)', e.line, 'CS1955');
      const vt = suggest(f.n, ['Log', 'Range', 'GetKey', 'Distance', 'Abs', 'Max', 'Min', 'Clamp', 'Sqrt', 'Sin', 'Cos']);
      throw cErr('Nie ma funkcji „' + f.n + '()”.' + (s ? ' Może chodziło o ' + s + '()?' : vt ? ' Może brakuje nazwy klasy, np. ' + ({ Log: 'Debug', Range: 'Random', GetKey: 'Input', Distance: 'Vector3' }[vt] || 'Mathf') + '.' + vt + '(…)?' : ' Zadeklaruj ją w klasie: void ' + f.n + '() { … }'), e.line, 'CS0103');
    }
    if (f.k === 'Member') {
      if (f.o.k === 'Name' && f.o.n === 'UnityEngine') { f.o = { k: 'Name', n: f.n, line: f.line }; }
      if (f.o.k === 'Name' && f.o.n === 'UnityEngine') f.o.qual = true;
      let ot;
      if (f.o.k === 'This') { exprT(f.o, sc); const um = ctx.methods[f.n]; if (um) { e.f = { k: 'Name', n: f.n, line: f.line }; return callT(e, sc, isStmt); } const mb = MB_CALLS[f.n]; if (mb) { e.f = { k: 'Name', n: f.n, line: f.line }; return callT(e, sc, isStmt); } throw cErr('Klasa ' + ctx.cls.name + ' nie ma funkcji ' + f.n + '().', e.line, 'CS1061'); }
      if (f.o.k === 'Member' && f.o.o.k === 'Name' && f.o.o.n === 'UnityEngine') { f.o = { k: 'Name', n: f.o.n, line: f.line, qual: true }; }
      ot = exprT(f.o, sc);
      const at = argsT(e, sc);
      let tb, tn = ot, kind = 'inst';
      if (typeof ot === 'string' && ot.startsWith('static:')) {
        tn = ot.slice(7); tb = STATIC[tn]; kind = 'static';
        if (tn === 'Random' && ctx.usesSystem && !f.o.qual) throw cErr('„Random” jest niejednoznaczne: jest i w UnityEngine, i w System. Usuń „using System;” albo napisz UnityEngine.Random.' + f.n + '(…).', e.line, 'CS0104');
      } else if (ot === 'any') { e.dyn = true; return 'any'; }
      else tb = instTable(ot);
      if (!tb) throw cErr('Typ ' + ot + ' nie ma funkcji ' + f.n + '().', e.line, 'CS1061');
      const m = findMember(tb, f.n, f, kind, tn);
      if (!m.sig) throw cErr('„' + f.n + '” to pole, nie funkcja — napisz bez nawiasów: ' + exprLabel(f.o) + '.' + f.n, e.line, 'CS1955');
      e.m = m; e.st = kind === 'static';
      const r = m.sig(at, e, ctx);
      if (e.mutates && !isVarExpr(f.o)) e.mutates = false;
      return r;
    }
    exprT(f, sc);
    throw cErr('Tego nie można wywołać jak funkcji.', e.line, 'CS1955');
  }
  function newT(e, sc) {
    const t = normT(e.type); e.type = t;
    const at = argsT(e, sc);
    const nums = (min, max) => { nArgs(e, min, max, 'new ' + t); at.forEach((a, i) => need(a, 'float', e, i, 'new ' + t)); };
    switch (t) {
      case 'Vector2': nums(0, 2); if (at.length === 1) throw cErr('new Vector2 potrzebuje dwóch liczb: x i y.', e.line, 'CS1729'); return t;
      case 'Vector3': nums(0, 3); if (at.length === 1) throw cErr('new Vector3 potrzebuje dwóch albo trzech liczb: x, y, z.', e.line, 'CS1729'); return t;
      case 'Color': nums(0, 4); if (at.length && at.length < 3) throw cErr('new Color potrzebuje 3 albo 4 liczb (r, g, b, a) od 0 do 1.', e.line, 'CS1729'); return t;
      case 'WaitForSeconds': nArgs(e, 1, 1, 'new WaitForSeconds'); need(at[0], 'float', e, 0, 'new WaitForSeconds'); return t;
      case 'WaitForEndOfFrame': case 'WaitForFixedUpdate': return 'WaitForSeconds';
      case 'GameObject': throw cErr('Nowe obiekty w Unity tworzy się przez Instantiate(prefab, pozycja, Quaternion.identity).', e.line, 'KP030');
    }
    if (isList(t)) {
      checkTypeIn(sc.ctx, elemOf(t), e.line);
      if (e.init) typeInit(e.init, t, sc, e.line, 'lista');
      return t;
    }
    if (COMPS.includes(t) || t === sc.ctx.cls.name) throw cErr('Komponentów nie tworzy się przez new — weź istniejący: GetComponent<' + t + '>().', e.line, 'KP031');
    if (t === 'List') throw cErr('List potrzebuje typu: new List<int>()', e.line, 'CS0305');
    checkTypeIn(sc.ctx, t, e.line);
    throw cErr('Nie można utworzyć ' + t + ' przez new.', e.line, 'CS0144');
  }

  // --- metody odziedziczone z MonoBehaviour ---
  const objSig = (name) => (at, n) => {
    nArgs(n, 1, 2, name);
    if (at[0] !== 'GameObject' && !COMPS.includes(at[0]) && at[0] !== 'any' && at[0] !== 'null') throw cErr(name + ' potrzebuje obiektu (GameObject), a dostał ' + at[0] + '.', n.line, 'CS1503');
    if (at.length > 1) need(at[1], 'float', n, 1, name);
    return 'void';
  };
  const MB_CALLS = {
    Destroy: { sig: objSig('Destroy'), f: (rt, inst, a, n) => rt.destroy(a[0], a.length > 1 ? a[1] : 0, n) },
    Instantiate: { sig: (at, n) => { nArgs(n, 1, 3, 'Instantiate'); if (at[0] !== 'GameObject' && at[0] !== 'any') throw cErr('Instantiate potrzebuje prefabu typu GameObject, a dostał ' + at[0] + '.', n.line, 'CS1503'); if (at.length > 1 && !isVec(at[1]) && at[1] !== 'Transform') throw cErr('Drugi argument Instantiate to pozycja (Vector3).', n.line, 'CS1503'); if (at.length === 2 && isVec(at[1])) throw cErr('Instantiate z pozycją potrzebuje też obrotu: Instantiate(prefab, pozycja, Quaternion.identity).', n.line, 'CS1501'); if (at.length > 2 && at[2] !== 'Quaternion') throw cErr('Trzeci argument Instantiate to obrót, np. Quaternion.identity.', n.line, 'CS1503'); return 'GameObject'; },
      f: (rt, inst, a, n) => rt.instantiate(a[0], a[1], a[2], n) },
    Invoke: { sig: (at, n) => { nArgs(n, 2, 2, 'Invoke'); need(at[0], 'string', n, 0, 'Invoke'); need(at[1], 'float', n, 1, 'Invoke'); return 'void'; }, f: (rt, inst, a, n) => rt.invoke(inst, a[0], a[1], -1, n) },
    InvokeRepeating: { sig: (at, n) => { nArgs(n, 3, 3, 'InvokeRepeating'); need(at[0], 'string', n, 0, 'InvokeRepeating'); need(at[1], 'float', n, 1, 'InvokeRepeating'); need(at[2], 'float', n, 2, 'InvokeRepeating'); return 'void'; }, f: (rt, inst, a, n) => rt.invoke(inst, a[0], a[1], a[2], n) },
    CancelInvoke: { sig: (at, n) => { nArgs(n, 0, 1, 'CancelInvoke'); return 'void'; }, f: (rt, inst, a) => { inst.invokes = a.length ? inst.invokes.filter(x => x.name !== a[0]) : []; } },
    IsInvoking: { sig: (at, n) => { nArgs(n, 0, 1, 'IsInvoking'); return 'bool'; }, f: (rt, inst, a) => inst.invokes.some(x => !a.length || x.name === a[0]) },
    StartCoroutine: { sig: (at, n) => { nArgs(n, 1, 1, 'StartCoroutine'); if (at[0] !== 'IEnumerator' && at[0] !== 'string' && at[0] !== 'any') throw cErr('StartCoroutine potrzebuje wywołania korutyny, np. StartCoroutine(Odliczaj());', n.line, 'CS1503'); return 'Coroutine'; }, f: (rt, inst, a, n) => rt.startCoro(inst, a[0], n) },
    StopAllCoroutines: { sig: (at, n) => { nArgs(n, 0, 0, 'StopAllCoroutines'); return 'void'; }, f: (rt, inst) => { inst.coros.forEach(c => { c.dead = true; }); inst.coros = []; } },
    StopCoroutine: { sig: (at, n) => { nArgs(n, 1, 1, 'StopCoroutine'); return 'void'; }, f: (rt, inst, a) => { if (a[0] && a[0].coro) a[0].coro.dead = true; else if (typeof a[0] === 'string') inst.coros.forEach(c => { if (c.name === a[0]) c.dead = true; }); } },
    GetComponent: { sig: (at, n, ctx) => genSig('GetComponent')(at, n, ctx), f: (rt, inst, a, n) => getComp(inst.go, n.gen, rt) },
    print: { sig: (at, n) => { nArgs(n, 1, 1, 'print'); return 'void'; }, f: (rt, inst, a, n) => rt.log(str(a[0], n.args[0].ty), 'log', n.line) },
    CompareTag: { sig: sig(['string'], 'bool', 'CompareTag'), f: (rt, inst, a, n) => { rt.checkTag(a[0], n); return inst.go.tag === a[0]; } },
  };

  /* ======================= WYKONANIE ======================= */
  const BRK = { c: 'b' }, CNT = { c: 'c' };
  function eqv(a, b) {
    if (a instanceof Vec) return a.eq(b);
    if (a instanceof Enum || b instanceof Enum) return a === b;
    const na = a === null || a === undefined || (a && a.isGO && a.destroyed) || (a && a.comp && a.go.destroyed);
    const nb = b === null || b === undefined || (b && b.isGO && b.destroyed) || (b && b.comp && b.go.destroyed);
    if (na || nb) return na && nb;
    if (a && a.comp && b && b.comp) return a.go === b.go && a.comp === b.comp;
    if (a instanceof Col && b instanceof Col) return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
    return a === b;
  }
  function defVal(t) {
    if (NUM[t]) return 0;
    if (t === 'bool') return false;
    if (t === 'Vector2') return V2(0, 0);
    if (t === 'Vector3') return V3(0, 0, 0);
    if (t === 'Color') return new Col(0, 0, 0, 0);
    if (t === 'Quaternion') return new Quat();
    if (t === 'KeyCode') return en('KeyCode', 'None');
    if (t === 'char') return '\0';
    return null;
  }
  function conv(v, from, to) {
    if (to === 'Vector2' && v instanceof Vec && v.d !== 2) return v.as(2);
    if (to === 'Vector3' && v instanceof Vec && v.d !== 3) return v.as(3);
    if ((to === 'int' || to === 'long') && typeof v === 'string') return v.charCodeAt(0);
    return v;
  }

  class Interp {
    constructor(prog, rt) { this.prog = prog; this.rt = rt; }
    fieldInit(inst, f) {
      if (!f.init) return defVal(f.type);
      const fr = { inst, s: new Array(f.slots || 0), depth: 0 };
      if (f.init.k === 'ArrInit') return this.arrInit(f.init, fr);
      return conv(this.ev(f.init, fr), f.init.ty, f.type);
    }
    arrInit(init, fr) {
      const a = init.items.map(it => conv(this.ev(it, fr), it.ty, init.et));
      if (init.isList) return { list: true, a, v: 0, et: init.et };
      a.et = init.et; return a;
    }
    call(inst, m, args, line) {
      const fr = { inst, s: new Array(m.slots || 0), depth: 0 };
      m.params.forEach((p, i) => { fr.s[p.slot] = conv(args[i], null, p.type); });
      if (m.isCoro) return { coroGen: this.run(m.body, fr), name: m.name, inst };
      const rt = this.rt;
      if (++rt.depth > 200) { rt.depth = 0; throw rErr('StackOverflowException', 'Funkcja ' + m.name + '() wywołuje samą siebie bez końca.', line || m.line); }
      try {
        const g = this.run(m.body, fr);
        let r = g.next();
        if (!r.done) throw rErr('InvalidOperation', 'yield poza korutyną.', m.line);
        const v = r.value;
        if (v && v.c === 'r') return conv(v.v, null, m.ret);
        return undefined;
      } finally { rt.depth--; }
    }
    *run(s, fr) {
      const rt = this.rt;
      if (++rt.ops > rt.maxOps) throw rErr('Zawieszenie', 'Kod wykonuje się bez końca — prawdopodobnie pętla nigdy się nie kończy (np. while bez zmiany warunku). Prawdziwe Unity by się teraz zawiesiło.', s.line);
      switch (s.k) {
        case 'Block': for (const x of s.body) { const r = yield* this.run(x, fr); if (r) return r; } return;
        case 'Empty': return;
        case 'Expr': this.ev(s.e, fr); return;
        case 'Local': for (const d of s.decls) fr.s[d.slot] = d.init ? (d.init.k === 'ArrInit' ? this.arrInit(d.init, fr) : conv(this.ev(d.init, fr), d.init.ty, d.t)) : undefined; return;
        case 'If': if (this.ev(s.c, fr)) return yield* this.run(s.a, fr); if (s.b) return yield* this.run(s.b, fr); return;
        case 'While': while (this.ev(s.c, fr)) { const r = yield* this.run(s.body, fr); if (r === BRK) break; if (r && r !== CNT) return r; if (++rt.ops > rt.maxOps) this.hang(s); } return;
        case 'DoWhile': do { const r = yield* this.run(s.body, fr); if (r === BRK) break; if (r && r !== CNT) return r; if (++rt.ops > rt.maxOps) this.hang(s); } while (this.ev(s.c, fr)); return;
        case 'For':
          for (const x of s.init) yield* this.run(x, fr);
          while (!s.c || this.ev(s.c, fr)) {
            const r = yield* this.run(s.body, fr);
            if (r === BRK) break; if (r && r !== CNT) return r;
            for (const x of s.it) this.ev(x.e, fr);
            if (++rt.ops > rt.maxOps) this.hang(s);
          }
          return;
        case 'Foreach': {
          const c = this.ev(s.e, fr);
          if (c === null || c === undefined) throw rErr('NullReferenceException', 'foreach po pustej (null) kolekcji „' + exprLabel(s.e) + '”.', s.line);
          const isL = !!c.list, arr = isL ? c.a : typeof c === 'string' ? c.split('') : c, ver = isL ? c.v : 0;
          for (let i = 0; i < arr.length; i++) {
            if (isL && c.v !== ver) throw rErr('InvalidOperationException', 'Lista została zmieniona (Add/Remove) w trakcie foreach. Zmieniaj ją po pętli albo użyj zwykłego for idącego od końca.', s.line);
            fr.s[s.slot] = conv(arr[i], null, s.vt);
            const r = yield* this.run(s.body, fr);
            if (r === BRK) break; if (r && r !== CNT) return r;
          }
          if (isL && c.v !== ver) throw rErr('InvalidOperationException', 'Lista została zmieniona (Add/Remove) w trakcie foreach. Zmieniaj ją po pętli albo użyj zwykłego for idącego od końca.', s.line);
          return;
        }
        case 'Return': return { c: 'r', v: s.e ? conv(this.ev(s.e, fr), s.e.ty, null) : undefined };
        case 'Break': return BRK;
        case 'Continue': return CNT;
        case 'YieldBreak': return { c: 'r' };
        case 'Yield': { const v = this.ev(s.e, fr); yield (s.nextFrame ? null : v); return; }
      }
    }
    hang(s) { throw rErr('Zawieszenie', 'Pętla w linii ' + s.line + ' nigdy się nie kończy — warunek jest ciągle prawdziwy. Prawdziwe Unity by się teraz zawiesiło.', s.line); }
    getVar(e, fr) {
      if (e.ref === 'local') { const v = fr.s[e.slot]; if (v === undefined) throw rErr('CS0165', 'Zmienna „' + e.n + '” nie ma jeszcze wartości — nadaj ją przy deklaracji.', e.line); return v; }
      if (e.ref === 'field') return e.f.isStatic ? this.rt.statics[e.f.name] : fr.inst.f[e.f.name];
      if (e.ref === 'mb') return this.mbProp(e.n, fr, e);
    }
    setVar(e, fr, v) {
      if (e.k === 'Paren') return this.setVar(e.e, fr, v);
      if (e.k === 'Name') {
        if (e.ref === 'local') { fr.s[e.slot] = v; return; }
        if (e.ref === 'field') { if (e.f.isStatic) this.rt.statics[e.f.name] = v; else fr.inst.f[e.f.name] = v; return; }
        if (e.ref === 'mb') { const g = fr.inst.go; if (e.n === 'name') g.name = v; else if (e.n === 'tag') { this.rt.checkTag(v, e); g.tag = v; } else if (e.n === 'enabled') fr.inst.enabled = v; return; }
      }
      if (e.k === 'Member') {
        if (e.ref === 'field') { if (e.f.isStatic) this.rt.statics[e.f.name] = v; else fr.inst.f[e.f.name] = v; return; }
        if (e.ref === 'ofield') { const o = this.ev(e.o, fr); const inst = o.inst; if (e.f.isStatic) this.rt.statics[e.f.name] = v; else inst.f[e.f.name] = v; return; }
        if (e.vfield) { const o = this.ev(e.o, fr); this.setVar(e.o, fr, o.with(e.n, v)); return; }
        const o = e.st ? null : this.ev(e.o, fr);
        if (!e.st && (o === null || o === undefined)) throw this.nullErr(e.o, e.line);
        e.prop.set(o, v, this.rt, e); return;
      }
      if (e.k === 'Index') {
        const o = this.ev(e.o, fr), i = this.ev(e.i, fr);
        if (o === null || o === undefined) throw this.nullErr(e.o, e.line);
        const arr = o.list ? o.a : o;
        if (i < 0 || i >= arr.length) throw this.idxErr(e, i, arr.length, !!o.list);
        arr[i] = v; return;
      }
    }
    idxErr(e, i, len, isL) { const f = len === 1 ? '' : (len % 10 >= 2 && len % 10 <= 4 && (len % 100 < 12 || len % 100 > 14)) ? 'y' : 'ów'; return rErr(isL ? 'ArgumentOutOfRangeException' : 'IndexOutOfRangeException', 'Element numer ' + i + ' nie istnieje — ' + exprLabel(e.o) + ' ma ' + len + ' element' + f + (len ? ' (numery od 0 do ' + (len - 1) + ').' : '.'), e.line); }
    nullErr(o, line) {
      const lbl = exprLabel(o);
      if (o.k === 'Name' && o.ref === 'field' && isRef(o.f.type)) return rErr('NullReferenceException', 'Pole „' + o.n + '” jest puste (null). ' + (o.f.serial ? 'Przypisz mu obiekt w Inspectorze (przeciągnij z hierarchii) albo ustaw je w Start().' : 'Ustaw je w Start(), np. ' + o.n + ' = GetComponent<' + o.f.type + '>();'), line);
      if (o.k === 'Call' && o.gen) return rErr('NullReferenceException', 'GetComponent<' + o.gen + '>() zwróciło null — obiekt nie ma komponentu ' + o.gen + '.', line);
      return rErr('NullReferenceException', '„' + lbl + '” jest puste (null).', line);
    }
    mbProp(n, fr, e) {
      const g = fr.inst.go;
      if (n === 'transform') return g.c('Transform');
      if (n === 'gameObject') return g;
      if (n === 'name') return g.name;
      if (n === 'tag') return g.tag;
      if (n === 'enabled') return fr.inst.enabled;
    }
    ev(e, fr) {
      switch (e.k) {
        case 'Num': return e.v;
        case 'Str': return e.v;
        case 'Bool': return e.v;
        case 'Null': return null;
        case 'Paren': return this.ev(e.e, fr);
        case 'This': return fr.inst.self;
        case 'IStr': return e.parts.map(p => typeof p === 'string' ? p : str(this.ev(p.e, fr), p.e.ty, p.fmt)).join('');
        case 'Name': return this.getVar(e, fr);
        case 'Member': {
          if (e.ref === 'field') return e.f.isStatic ? this.rt.statics[e.f.name] : fr.inst.f[e.f.name];
          if (e.ref === 'ofield') { const o = this.ev(e.o, fr); if (!o) throw this.nullErr(e.o, e.line); return e.f.isStatic ? this.rt.statics[e.f.name] : o.inst.f[e.f.name]; }
          if (e.st) return e.prop.get(null, this.rt, e);
          const o = this.ev(e.o, fr);
          if (o === null || o === undefined) throw this.nullErr(e.o, e.line);
          if (e.dyn) return o[e.n];
          return e.prop.get(o, this.rt, e);
        }
        case 'Index': {
          const o = this.ev(e.o, fr), i = this.ev(e.i, fr);
          if (o === null || o === undefined) throw this.nullErr(e.o, e.line);
          const arr = o.list ? o.a : o;
          if (i < 0 || i >= arr.length) throw this.idxErr(e, i, arr.length, !!o.list);
          return arr[i];
        }
        case 'Call': return this.evCall(e, fr);
        case 'New': return this.evNew(e, fr);
        case 'NewArr': {
          if (e.init) { const a = this.arrInit(e.init, fr); return a; }
          const n = this.ev(e.size, fr);
          if (n < 0) throw rErr('OverflowException', 'Rozmiar tablicy nie może być ujemny.', e.line);
          const a = new Array(n).fill(0).map(() => defVal(e.et)); a.et = e.et; return a;
        }
        case 'Cast': {
          const v = this.ev(e.e, fr);
          if (e.type === 'int' || e.type === 'long') { if (typeof v === 'string') return v.charCodeAt(0); return Math.trunc(v); }
          if (e.type === 'float') return typeof v === 'string' ? v.charCodeAt(0) : v;
          if (e.type === 'Vector2' || e.type === 'Vector3') return conv(v, null, e.type);
          return v;
        }
        case 'Unary': { const v = this.ev(e.e, fr); if (e.op === '!') return !v; if (e.op === '-') return v instanceof Vec ? v.mul(-1) : -v; return v; }
        case 'Pre': case 'Post': {
          const v = this.lget(e.e, fr), nv = e.op === '++' ? v + 1 : v - 1;
          this.setVar(e.e, fr, nv); return e.k === 'Pre' ? nv : v;
        }
        case 'Tern': return this.ev(e.c, fr) ? conv(this.ev(e.a, fr), null, e.ty) : conv(this.ev(e.b, fr), null, e.ty);
        case 'Assign': {
          if (e.op === '=') {
            const v = e.v.k === 'ArrInit' ? this.arrInit(e.v, fr) : conv(this.ev(e.v, fr), e.v.ty, e.t.ty);
            this.setVar(e.t, fr, v); return v;
          }
          const cur = this.lget(e.t, fr), r = this.ev(e.v, fr), op = e.op[0];
          let nv;
          if (cur instanceof Vec) nv = op === '+' ? cur.add(r) : op === '-' ? cur.sub(r) : op === '*' ? cur.mul(r) : cur.mul(1 / r);
          else if (typeof cur === 'string' || (op === '+' && typeof r === 'string')) nv = str(cur, e.t.ty) + str(r, e.v.ty);
          else nv = this.arith(op, cur, r, e.intOp, e);
          this.setVar(e.t, fr, nv); return nv;
        }
        case 'Bin': return this.evBin(e, fr);
      }
      throw rErr('Błąd', 'Nieobsługiwane wyrażenie.', e.line);
    }
    lget(e, fr) { return this.ev(e, fr); }
    arith(op, a, b, intOp, e) {
      switch (op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': if (intOp) { if (b === 0) throw rErr('DivideByZeroException', 'Dzielenie liczby całkowitej (int) przez zero.', e.line); return Math.trunc(a / b); } return a / b;
        case '%': if (intOp && b === 0) throw rErr('DivideByZeroException', 'Reszta z dzielenia przez zero.', e.line); return a % b;
      }
    }
    evBin(e, fr) {
      const op = e.op;
      if (op === '&&') return !!this.ev(e.l, fr) && !!this.ev(e.r, fr);
      if (op === '||') return !!this.ev(e.l, fr) || !!this.ev(e.r, fr);
      const a = this.ev(e.l, fr), b = this.ev(e.r, fr);
      switch (op) {
        case '==': return eqv(a, b);
        case '!=': return !eqv(a, b);
        case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b;
      }
      if (e.ty === 'string') return str(a, e.l.ty) + str(b, e.r.ty);
      if (e.vec) {
        if (e.vec === 'k*') return b.mul(a);
        if (op === '+') return a.add(b); if (op === '-') return a.sub(b);
        if (op === '*') return a.mul(b); if (op === '/') return a.mul(1 / b);
      }
      if (e.col) { if (op === '*' && typeof b === 'number') return new Col(a.r * b, a.g * b, a.b * b, a.a * b); return new Col(a.r + (op === '-' ? -b.r : b.r), a.g + (op === '-' ? -b.g : b.g), a.b + (op === '-' ? -b.b : b.b), a.a + (op === '-' ? -b.a : b.a)); }
      if (e.ty === 'any' && typeof a !== 'number') { if (a instanceof Vec) return op === '+' ? a.add(b) : op === '-' ? a.sub(b) : a.mul(op === '/' ? 1 / b : b); }
      return this.arith(op, a, b, e.intDiv || e.intMod, e);
    }
    evArgs(e, fr) { return e.args.map(a => this.ev(a, fr)); }
    evCall(e, fr) {
      const rt = this.rt;
      if (e.um) { const args = e.args.map((a, i) => conv(this.ev(a, fr), a.ty, e.um.params[i].type)); return this.call(fr.inst, e.um, args, e.line); }
      if (e.mb) return e.mb.f(rt, fr.inst, this.evArgs(e, fr), e);
      const f = e.f;
      if (e.st) return e.m.f(null, this.evArgs(e, fr), rt, e);
      const o = this.ev(f.o, fr);
      if (o === null || o === undefined) throw this.nullErr(f.o, e.line);
      const args = this.evArgs(e, fr);
      const r = e.m.f(o, args, rt, e);
      if (e.mutates) { this.setVar(f.o, fr, r); return undefined; }
      return r;
    }
    evNew(e, fr) {
      const a = this.evArgs(e, fr);
      switch (e.type) {
        case 'Vector2': return V2(a[0] || 0, a[1] || 0);
        case 'Vector3': return V3(a[0] || 0, a[1] || 0, a[2] || 0);
        case 'Color': return new Col(a[0] || 0, a[1] || 0, a[2] || 0, a.length > 3 ? a[3] : 1);
        case 'WaitForSeconds': return { wait: a[0] };
        case 'WaitForEndOfFrame': case 'WaitForFixedUpdate': return null;
      }
      if (isList(e.type)) { const l = { list: true, a: [], v: 0, et: elemOf(e.type) }; if (e.init) l.a = this.arrInit(e.init, fr).a; return l; }
      return null;
    }
  }

  /* ======================= ŚWIAT ======================= */
  let goId = 1;
  class GO {
    constructor(def, rt) {
      this.id = goId++; this.isGO = true; this.def = def; this.rt = rt;
      this.name = def.name; this.tag = def.tag || 'Untagged'; this.active = def.active !== false; this.destroyed = false;
      const p = def.pos || [0, 0, 0];
      this.pos = V3(p[0], p[1], p[2] || 0); this.scale = V3(1, 1, 1); this.rot = def.rot || 0;
      this.look = def.look || null;
      const sz = def.size || [1, 1]; this.w = sz[0]; this.h = sz[1];
      this.sr = def.look ? { flipX: !!def.flipX, flipY: false, enabled: true, color: new Col(1, 1, 1, 1) } : null;
      this.rb = def.rb ? { vel: V2(...(def.rb.vel || [0, 0])), gravity: def.rb.gravity === undefined ? 1 : def.rb.gravity, type: def.rb.type || 'Dynamic', mass: 1 } : null;
      this.col = def.col ? { trigger: !!def.col.trigger, enabled: true, w: (def.col.size || sz)[0], h: (def.col.size || sz)[1] } : null;
      this.ui = def.ui ? { text: def.ui.text || '', size: def.ui.size || 22, color: new Col(1, 1, 1, 1), x: def.ui.x, y: def.ui.y, align: def.ui.align || 'left', enabled: true } : null;
      this.scripts = []; this.cmp = {}; this.moving = false; this.prev = this.pos; this.data = Object.assign({}, def.data || {});
      this.contacts = new Set(); this.triggers = new Set();
    }
    c(T) { return this.cmp[T] || (this.cmp[T] = { comp: T, go: this }); }
    box() { const sx = Math.abs(this.scale.x), sy = Math.abs(this.scale.y); const w = (this.col ? this.col.w : this.w) * sx, h = (this.col ? this.col.h : this.h) * sy; const y = this.rt.mode3d ? this.pos.z : this.pos.y; return { x: this.pos.x - w / 2, y: y - h / 2, w, h }; }
  }
  const overlap = (a, b, eps) => a.x < b.x + b.w + (eps || 0) && b.x < a.x + a.w + (eps || 0) && a.y < b.y + b.h + (eps || 0) && b.y < a.y + a.h + (eps || 0);

  class World {
    constructor(prog, scene, opts) {
      opts = opts || {};
      this.prog = prog; this.scene = scene; this.opts = opts;
      this.prefs = opts.prefs || {}; this.statics = {};
      this.logs = []; this.err = null; this.warns = prog ? prog.warns.slice() : [];
      this.t = 0; this.frame = 0; this.dt = 1 / 60; this.rawDt = this.dt; this.timeScale = 1; this.acc = 0;
      this.keys = new Set(); this.prevKeys = new Set(); this.axisSmooth = { Horizontal: 0, Vertical: 0 };
      this.ops = 0; this.maxOps = opts.maxOps || 400000; this.depth = 0;
      let seed = opts.seed || 12345; this.rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      this.sceneName = scene.name || 'Poziom1'; this.mode3d = !!scene.mode3d;
      this.tags = new Set(['Untagged', 'Player', 'MainCamera', 'Respawn', 'Finish', 'EditorOnly', 'GameController'].concat(scene.tags || []));
      this.reloads = 0; this.events = []; this.stats = { spawned: 0, destroyed: {}, logs: 0 };
      this.interp = prog ? new Interp(prog, this) : null;
      if (prog) prog.cls.fields.forEach(f => { if (f.isStatic) this.statics[f.name] = this.safe(() => this.interp.fieldInit({ f: {} }, f)); });
      this.load();
    }
    safe(fn) { try { return fn(); } catch (e) { this.fail(e); return null; } }
    fail(e) {
      if (this.err) return;
      if (e instanceof CSErr) this.err = e;
      else if (e instanceof RangeError) this.err = rErr('StackOverflowException', 'Za głęboka rekurencja — funkcja wywołuje samą siebie bez końca.', 0);
      else { this.err = rErr('Błąd', String(e && e.message || e), 0); this.err.js = e; }
    }
    load() {
      this.objs = []; this.pendingLoad = false; this.coroAll = [];
      const sc = this.scene;
      this.prefabs = {};
      Object.entries(sc.prefabs || {}).forEach(([k, d]) => { const g = new GO(Object.assign({ name: k }, d), this); g.isPrefab = true; this.prefabs[k] = g; });
      sc.objects.forEach(d => { const g = new GO(d, this); this.objs.push(g); });
      this.started = false;
      if (this.prog) {
        const host = this.objs.find(g => g.def.script);
        if (!host) throw new Error('Lekcja bez obiektu ze skryptem');
        this.host = host;
        this.inst = this.attach(host);
      }
    }
    attach(g) {
      const inst = { cls: this.prog.cls, go: g, f: {}, invokes: [], coros: [], enabled: true, started: false };
      inst.self = { comp: 'Script', go: g, inst };
      g.cmp[this.prog.cls.name] = inst.self;
      g.scripts.push(inst);
      this.prog.cls.fields.forEach(f => { if (!f.isStatic) inst.f[f.name] = this.safe(() => this.interp.fieldInit(inst, f)); });
      // Inspector: referencje i nadpisania
      const ov = Object.assign({}, this.scene.refs || {}, this.opts.overrides || {});
      this.prog.cls.fields.forEach(f => {
        if (!f.serial || !(f.name in ov)) return;
        const v = ov[f.name];
        if (v && typeof v === 'object' && v.ref !== undefined) inst.f[f.name] = this.resolveRef(v.ref, f.type);
        else if (typeof v === 'string' && isRef(f.type) && f.type !== 'string') inst.f[f.name] = this.resolveRef(v, f.type);
        else if (f.type === 'KeyCode' && typeof v === 'string') inst.f[f.name] = en('KeyCode', v);
        else if (isVec(f.type) && Array.isArray(v)) inst.f[f.name] = f.type === 'Vector2' ? V2(v[0], v[1]) : V3(v[0], v[1], v[2] || 0);
        else if ((isNum(f.type) && typeof v === 'number') || (f.type === 'bool' && typeof v === 'boolean') || (f.type === 'string' && typeof v === 'string')) inst.f[f.name] = f.type === 'int' ? Math.trunc(v) : v;
      });
      this.callMsg(inst, 'Awake');
      return inst;
    }
    resolveRef(name, type) {
      if (name === null || name === '') return null;
      const g = this.prefabs[name] || this.objs.find(o => o.name === name);
      if (!g) return null;
      if (type === 'GameObject') return g;
      if (isArr(type)) return null;
      return getComp(g, type, this);
    }
    checkTag(t, n) {
      if (!this.tags.has(t)) {
        const s = suggest(t, [...this.tags]);
        throw rErr('UnityException', 'Tag „' + t + '” nie istnieje (Tag: ' + t + ' is not defined).' + (s ? ' Może chodziło o "' + s + '"?' : ' Tagi w tej scenie: ' + [...this.tags].filter(x => !['EditorOnly', 'MainCamera', 'Respawn', 'Finish', 'GameController'].includes(x)).join(', ') + '.'), n.line);
      }
    }
    log(msg, kind, line) { this.logs.push({ msg, kind: kind || 'log', line, t: this.t, frame: this.frame }); this.stats.logs++; if (this.logs.length > 3000) this.logs.splice(0, 1000); }
    axisRaw(a) {
      const k = this.keys;
      if (a === 'Horizontal') return (k.has('RightArrow') || k.has('D') ? 1 : 0) - (k.has('LeftArrow') || k.has('A') ? 1 : 0);
      return (k.has('UpArrow') || k.has('W') ? 1 : 0) - (k.has('DownArrow') || k.has('S') ? 1 : 0);
    }
    callMsg(inst, name, args) {
      const m = this.prog.methods[name];
      if (!m || this.err) return;
      if (inst.go.destroyed && name !== 'OnDestroy') return;
      this.safe(() => {
        const r = this.interp.call(inst, m, args || [], m.line);
        if (m.isCoro && r) this.startCoro(inst, r, m);
      });
    }
    // --- API dla skryptu ---
    destroy(o, delay, n) {
      if (o === null || o === undefined) return;
      if (o.isGO && o.isPrefab) throw rErr('InvalidOperation', 'Nie można zniszczyć prefabu (Destroying assets is not permitted). Zniszcz kopię zwróconą przez Instantiate.', n.line);
      const g = o.isGO ? o : o.go;
      if (g.destroyed) return;
      const when = this.t + (delay || 0);
      if (!o.isGO && o.comp !== 'Transform') { this.pendingComp = (this.pendingComp || []).concat([{ g, comp: o.comp, when, inst: o.inst }]); return; }
      if (o.comp === 'Transform') throw rErr('InvalidOperation', 'Nie można zniszczyć komponentu Transform. Napisz Destroy(gameObject) albo Destroy(other.gameObject).', n.line);
      g.dieAt = g.dieAt === undefined ? when : Math.min(g.dieAt, when);
    }
    instantiate(prefab, p, q, n) {
      if (prefab === null || prefab === undefined) throw rErr('ArgumentException', 'Obiekt do skopiowania jest pusty (null) — „The Object you want to instantiate is null”. Przypisz prefab w Inspectorze.', n.line);
      const src = prefab.isGO ? prefab : prefab.go;
      if (src.destroyed) throw rErr('MissingReferenceException', 'Prefab/obiekt do skopiowania został zniszczony.', n.line);
      if (this.objs.length > 1500) throw rErr('Zbyt wiele obiektów', 'W scenie jest ponad 1500 obiektów — gra by się zacięła. Niszcz niepotrzebne kopie (Destroy) albo ogranicz ich tworzenie.', n.line);
      const d = Object.assign({}, src.def, { name: src.name + '(Clone)' });
      const g = new GO(d, this);
      g.tag = src.tag;
      g.pos = p ? (p.comp === 'Transform' ? p.go.pos : asV(p, 3)) : src.pos;
      if (q) g.rot = q.ez || 0;
      g.scale = src.scale;
      if (src.rb) g.rb = Object.assign({}, src.rb);
      if (src.sr) g.sr = Object.assign({}, src.sr);
      if (src.col) g.col = Object.assign({}, src.col);
      g.data = Object.assign({}, src.data);
      g.born = this.t; g.clone = true;
      this.objs.push(g); this.stats.spawned++;
      this.events.push({ k: 'spawn', g });
      if (d.onSpawn) d.onSpawn(g, this);
      return g;
    }
    invoke(inst, name, delay, rep, n) {
      const m = this.prog.methods[name];
      if (!m) { const s = suggest(name, Object.keys(this.prog.methods)); throw rErr('Invoke', 'Nie można wywołać funkcji „' + name + '” (Trying to Invoke method: ' + this.prog.cls.name + '.' + name + ' couldn\'t be called).' + (s ? ' Może chodziło o "' + s + '"?' : ' Nazwa w cudzysłowie musi być dokładnie taka jak nazwa funkcji.'), n.line); }
      if (m.params.length) throw rErr('Invoke', 'Invoke działa tylko z funkcjami bez parametrów, a ' + name + ' ma parametry.', n.line);
      if (rep !== -1 && rep <= 0) throw rErr('Invoke', 'InvokeRepeating: odstęp musi być większy od 0.', n.line);
      inst.invokes.push({ name, at: this.t + delay, rep, m });
    }
    startCoro(inst, c, n) {
      if (typeof c === 'string') {
        const m = this.prog.methods[c];
        if (!m || !m.isCoro) throw rErr('StartCoroutine', 'Nie ma korutyny o nazwie „' + c + '”.', n.line);
        c = this.interp.call(inst, m, [], n.line);
      }
      if (!c || !c.coroGen) return null;
      if (!inst.go.active) throw rErr('StartCoroutine', 'Nie można uruchomić korutyny na nieaktywnym obiekcie „' + inst.go.name + '”.', n.line);
      const co = { gen: c.coroGen, name: c.name, inst, waitT: 0, waitFrame: -1, dead: false };
      inst.coros.push(co);
      this.stepCoro(co);
      return { coro: co };
    }
    stepCoro(co) {
      const r = co.gen.next();
      if (r.done) { co.dead = true; return; }
      const v = r.value;
      if (v && v.wait !== undefined) { co.waitT = this.t + v.wait; co.waitFrame = -1; }
      else if (v && v.coro) { co.waitCo = v.coro; }
      else { co.waitT = 0; co.waitFrame = this.frame; }
    }
    // --- pętla ---
    setKeys(arr) { this.prevKeys = this.keys; this.keys = new Set(arr); }
    step(rawDt, keyArr) {
      if (this.err) return false;
      this.ops = 0;
      this.rawDt = rawDt; const dt = Math.min(rawDt, 0.1) * this.timeScale; this.dt = dt;
      this.t += dt; this.frame++;
      this.setKeys(keyArr || []);
      ['Horizontal', 'Vertical'].forEach(a => {
        const target = this.axisRaw(a), cur = this.axisSmooth[a];
        let v = cur;
        if (target !== 0 && Math.sign(target) !== Math.sign(cur) && cur !== 0) v = 0;
        v = target === 0 ? (Math.abs(v) <= 3 * rawDt ? 0 : v - Math.sign(v) * 3 * rawDt) : Math.max(-1, Math.min(1, v + target * 3 * rawDt));
        this.axisSmooth[a] = v;
      });
      try { this.frameBody(dt); } catch (e) { this.fail(e); }
      return !this.err;
    }
    scriptsAll() { const out = []; this.objs.forEach(g => { if (!g.destroyed && g.active) g.scripts.forEach(s => out.push(s)); }); return out; }
    frameBody(dt) {
      this.objs.forEach(g => { g.prev = g.pos; });
      // Start
      this.scriptsAll().forEach(s => { if (!s.started && s.enabled) { s.started = true; this.callMsg(s, 'Start'); } });
      if (this.err) return;
      // Fizyka (stały krok)
      this.acc += dt;
      let n = 0;
      while (this.acc >= FIXED - 1e-9 && n < 8) {
        this.acc -= FIXED; n++;
        this.inFixed = true;
        this.scriptsAll().forEach(s => { if (s.enabled && s.started) this.callMsg(s, 'FixedUpdate'); });
        this.inFixed = false;
        if (this.err) return;
        this.physics(FIXED);
        if (this.err) return;
      }
      // zachowania obiektów lekcji
      this.objs.forEach(g => { if (!g.destroyed && g.active && g.def.update) g.def.update(g, this, dt); });
      // Update
      this.scriptsAll().forEach(s => { if (s.enabled && s.started) this.callMsg(s, 'Update'); });
      if (this.err) return;
      // Invoke
      this.scriptsAll().forEach(s => {
        const due = s.invokes.filter(iv => iv.at <= this.t + 1e-9);
        due.forEach(iv => {
          if (iv.rep > 0) iv.at += iv.rep; else s.invokes.splice(s.invokes.indexOf(iv), 1);
          if (s.enabled || true) this.callMsg(s, iv.name);
        });
      });
      if (this.err) return;
      // Korutyny
      this.scriptsAll().forEach(s => {
        s.coros.slice().forEach(co => {
          if (co.dead || this.err) return;
          if (co.waitCo) { if (!co.waitCo.dead) return; co.waitCo = null; }
          else if (co.waitFrame >= 0) { if (this.frame <= co.waitFrame) return; }
          else if (this.t + 1e-9 < co.waitT) return;
          this.safe(() => this.stepCoro(co));
        });
        s.coros = s.coros.filter(c => !c.dead);
      });
      if (this.err) return;
      // Late
      this.scriptsAll().forEach(s => { if (s.enabled && s.started) this.callMsg(s, 'LateUpdate'); });
      // niszczenie
      if (this.pendingComp) {
        this.pendingComp = this.pendingComp.filter(pc => {
          if (pc.when > this.t + 1e-9) return true;
          if (pc.comp === 'BoxCollider2D') pc.g.col = null; else if (pc.comp === 'Rigidbody2D') pc.g.rb = null; else if (pc.comp === 'SpriteRenderer') pc.g.sr = null;
          else if (pc.comp === 'Script') pc.g.scripts = pc.g.scripts.filter(s => s !== pc.inst);
          delete pc.g.cmp[pc.comp];
          this.events.push({ k: 'destroyComp', g: pc.g, comp: pc.comp });
          return false;
        });
      }
      const dying = this.objs.filter(g => g.dieAt !== undefined && g.dieAt <= this.t + 1e-9);
      dying.forEach(g => {
        g.scripts.forEach(s => this.callMsg(s, 'OnDestroy'));
        g.destroyed = true; g.scripts.forEach(s => s.coros.forEach(c => { c.dead = true; }));
        this.stats.destroyed[g.tag] = (this.stats.destroyed[g.tag] || 0) + 1;
        this.events.push({ k: 'destroy', g });
      });
      if (dying.length) this.objs = this.objs.filter(g => !g.destroyed);
      this.objs.forEach(g => { g.moving = Math.hypot(g.pos.x - g.prev.x, g.pos.y - g.prev.y, g.pos.z - g.prev.z) > 1e-4; });
      if (this.opts.each) this.opts.each(this);
      if (this.pendingLoad) {
        this.reloads++;
        this.events.push({ k: 'reload' });
        this.objs.forEach(g => { g.destroyed = true; });
        this.load();
      }
      if (this.err) return;
      if (this.prefsDirty && this.opts.onPrefs) { this.prefsDirty = false; this.opts.onPrefs(this.prefs); }
    }
    physics(h) {
      const live = this.objs.filter(g => !g.destroyed && g.active);
      const g3 = this.mode3d;
      // ruch ciał
      live.forEach(g => {
        if (!g.rb || g.rb.type === 'Static') return;
        if (g.rb.type === 'Dynamic' && !g3) g.rb.vel = V2(g.rb.vel.x, g.rb.vel.y - 9.81 * g.rb.gravity * h);
        if (g.rb.vel.x || g.rb.vel.y) g.pos = g3 ? V3(g.pos.x + g.rb.vel.x * h, g.pos.y, g.pos.z + g.rb.vel.y * h) : V3(g.pos.x + g.rb.vel.x * h, g.pos.y + g.rb.vel.y * h, g.pos.z);
      });
      const solids = live.filter(g => g.col && g.col.enabled && !g.col.trigger);
      // rozwiązywanie kolizji dla ciał dynamicznych
      live.forEach(g => {
        if (!g.rb || g.rb.type !== 'Dynamic' || !g.col || !g.col.enabled || g.col.trigger) return;
        for (let it = 0; it < 3; it++) {
          let moved = false;
          for (const o of solids) {
            if (o === g || (o.rb && o.rb.type === 'Dynamic')) continue;
            const a = g.box(), b = o.box();
            if (!overlap(a, b)) continue;
            const ox = Math.min(a.x + a.w - b.x, b.x + b.w - a.x), oy = Math.min(a.y + a.h - b.y, b.y + b.h - a.y);
            if (ox < oy) { const dir = a.x + a.w / 2 < b.x + b.w / 2 ? -1 : 1; g.pos = V3(g.pos.x + dir * ox, g.pos.y, g.pos.z); if (g.rb.vel.x * dir < 0) g.rb.vel = V2(0, g.rb.vel.y); }
            else { const dir = a.y + a.h / 2 < b.y + b.h / 2 ? -1 : 1; g.pos = g3 ? V3(g.pos.x, g.pos.y, g.pos.z + dir * oy) : V3(g.pos.x, g.pos.y + dir * oy, g.pos.z); if (g.rb.vel.y * dir < 0) g.rb.vel = V2(g.rb.vel.x, 0); }
            moved = true;
          }
          if (!moved) break;
        }
      });
      // zdarzenia kontaktu i wyzwalaczy — tylko dla obiektów, które ich słuchają
      const listen = live.filter(g => (g.scripts.length || g.def.onTrigger || g.def.onCollision) && g.col && g.col.enabled);
      for (const g of listen) {
        if (g.destroyed) continue;
        const a = g.box(), nowT = new Set(), nowC = new Set();
        for (const o of live) {
          if (o === g || !o.col || !o.col.enabled || o.destroyed || !o.active) continue;
          const b = o.box();
          if (g.col.trigger || o.col.trigger) { if (overlap(a, b)) nowT.add(o); }
          else if (overlap(a, b, 0.03) && (g.rb || o.rb)) nowC.add(o);
        }
        nowT.forEach(o => { if (!g.triggers.has(o)) this.fire(g, 'OnTriggerEnter2D', o.c('BoxCollider2D'), o, 'enter'); else this.fire(g, 'OnTriggerStay2D', o.c('BoxCollider2D'), o, 'stay'); });
        g.triggers.forEach(o => { if (!nowT.has(o)) this.fire(g, 'OnTriggerExit2D', o.c('BoxCollider2D'), o, 'exit'); });
        g.triggers = nowT;
        nowC.forEach(o => { if (!g.contacts.has(o)) this.fire(g, 'OnCollisionEnter2D', { other: o, rel: g.rb ? g.rb.vel : V2(0, 0) }, o, 'center'); else this.fire(g, 'OnCollisionStay2D', { other: o, rel: V2(0, 0) }, o, 'cstay'); });
        g.contacts.forEach(o => { if (!nowC.has(o)) this.fire(g, 'OnCollisionExit2D', { other: o, rel: V2(0, 0) }, o, 'cexit'); });
        g.contacts = nowC;
        if (this.err) return;
      }
    }
    fire(g, msg, arg, other, kind) {
      if (kind === 'enter' || kind === 'center') this.events.push({ k: kind, g, other });
      g.scripts.forEach(s => { if (s.enabled || true) this.callMsg(s, msg, [arg]); });
      if (kind === 'enter' && g.def.onTrigger) g.def.onTrigger(g, other, this);
      if (kind === 'center' && g.def.onCollision) g.def.onCollision(g, other, this);
    }
    // --- pomocnicze dla testów i edytora ---
    field(n) { if (!this.inst) return undefined; const f = this.prog.fields[n]; if (!f) return undefined; return f.isStatic ? this.statics[n] : this.inst.f[n]; }
    find(name) { return this.objs.find(g => g.name === name && !g.destroyed) || null; }
    byTag(t) { return this.objs.filter(g => g.tag === t && !g.destroyed && g.active); }
    get player() { return this.host; }
  }

  const API = { W, H, PPU, FIXED, CSErr, lex, parse, compile, World, Vec, Col, V2, V3, str, ffloat, KEYCODES, suggest, normT, isRef, isNum, isVec };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.CS = API;
})(typeof window !== 'undefined' ? window : globalThis);
