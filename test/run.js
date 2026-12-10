// Headless tests for the assembler and emulator.
// Run with `npm test` (Node) or `gjs test/run.js` from the repository root.
/* global require, process, imports, print */
/* jshint evil: true, -W067 */
(function () {
    'use strict';

    var isNode = typeof process !== 'undefined' && process.versions && process.versions.node;

    var readFile = function (path) {
        if (isNode) {
            return require('fs').readFileSync(path, 'utf8');
        }
        var bytes = imports.gi.GLib.file_get_contents(path)[1];
        return new TextDecoder('utf-8').decode(bytes);
    };

    var log = isNode ? function (s) { process.stdout.write(s + '\n'); } : print;

    var exit = function (code) {
        if (isNode) {
            process.exit(code);
        } else {
            imports.system.exit(code);
        }
    };

    // Minimal stand-ins for the Angular pieces the sources use.
    var services = {};
    var g = (0, eval)('this');
    g.angular = {
        isNumber: function (x) { return typeof x === 'number'; }
    };
    g.app = {
        service: function (name, def) {
            var factory = def[def.length - 1];
            var deps = def.slice(0, -1).map(function (d) { return services[d]; });
            services[name] = factory.apply(null, deps);
        }
    };

    ['src/emulator/opcodes.js', 'src/emulator/memory.js',
     'src/emulator/cpu.js', 'src/assembler/asm.js'].forEach(function (f) {
        // Strict mode turns any assignment to an undeclared variable into an error.
        (0, eval)('"use strict";\n' + readFile(f));
    });

    var assembler = services.assembler, cpu = services.cpu, memory = services.memory;

    // Assemble and run until halt (opcode 0) or fault. Returns the fault message, or null.
    var run = function (source) {
        cpu.reset();
        memory.reset();
        var code = assembler.go(source).code;
        for (var i = 0; i < code.length; i++) {
            memory.data[i] = code[i];
        }
        try {
            for (var steps = 0; steps < 10000 && cpu.step(); steps++) { /* run */ }
            return null;
        } catch (e) {
            return String(e);
        }
    };

    // Programs below put a variable `v` at address 2, after `jp s`.
    var V = 2;
    var OUT = 232;

    var outputText = function () {
        var s = '';
        for (var i = OUT; i < memory.data.length && memory.data[i] !== 0; i++) {
            s += String.fromCharCode(memory.data[i]);
        }
        return s;
    };

    var failures = 0, total = 0;
    var eq = function (name, actual, expected) {
        total++;
        var a = JSON.stringify(actual), e = JSON.stringify(expected);
        if (a === e) {
            log('ok   ' + name);
        } else {
            failures++;
            log('FAIL ' + name + '\n       expected ' + e + '\n       actual   ' + a);
        }
    };
    var state = function () {
        return {v: memory.data[V], carry: cpu.carry, zero: cpu.zero};
    };

    // --- ADD wraps and sets flags ---
    run('jp s\nv: db 200\ns: add [v], 100');
    eq('add number overflow wraps and sets carry', state(), {v: 44, carry: true, zero: false});

    run('jp s\nv: db 200\nw: db 100\ns: add [v], [w]');
    eq('add address overflow wraps and sets carry', state(), {v: 44, carry: true, zero: false});

    run('jp s\nv: db 1\ns: sub [v], 1\nadd [v], 5');
    eq('add without overflow clears flags', state(), {v: 5, carry: false, zero: false});

    run('jp s\nv: db 128\ns: add [v], 128');
    eq('add to exactly 256 gives 0 with carry and zero', state(), {v: 0, carry: true, zero: true});

    // --- checkOperation: zero flag after wrap, negative wrap ---
    run('jp s\nv: db 255\ns: inc [v]');
    eq('inc 255 wraps to 0 with carry and zero', state(), {v: 0, carry: true, zero: true});

    run('jp s\nv: db 255\ns: inc [v]\njz hit\ncp [v], 99\nhit:');
    eq('jz taken after inc wraps to 0', memory.data[V], 0);

    run('jp s\nv: db 0\ns: dec [v]');
    eq('dec 0 wraps to 255 with carry', state(), {v: 255, carry: true, zero: false});

    run('jp s\nv: db 5\ns: sub [v], 5');
    eq('sub to 0 sets zero only', state(), {v: 0, carry: false, zero: true});

    run('jp s\nv: db 3\ns: cmp [v], 3');
    eq('cmp equal sets zero only', state(), {v: 3, carry: false, zero: true});

    run('jp s\nv: db 2\ns: cmp [v], 3');
    eq('cmp less sets carry only', state(), {v: 2, carry: true, zero: false});

    // --- duplicate labels ---
    var dupError = null;
    try {
        assembler.go('a: db 1\nb: db 2\na: db 3');
    } catch (e) {
        dupError = e;
    }
    eq('duplicate label rejected', dupError, {error: 'Duplicate label: a', line: 2});

    dupError = null;
    try {
        assembler.go('loop: db 1\nLOOP: db 2');
    } catch (e) {
        dupError = e;
    }
    eq('duplicate label rejected case-insensitively', dupError, {error: 'Duplicate label: LOOP', line: 1});

    // --- output area: 24 cells (232..255) ---
    var s24 = 'ABCDEFGHIJKLMNOPQRSTUVWX';
    eq('24-char print does not fault', run('jp s\nm: db "' + s24 + '"\ndb 0\ns: prns [m]'), null);
    eq('24-char print fills the output area', outputText(), s24);

    eq('23-char print does not fault', run('jp s\nm: db "' + s24.slice(0, 23) + '"\ndb 0\ns: prns [m]'), null);
    eq('23-char print output', outputText(), s24.slice(0, 23));

    run('jp s\nm: db "' + s24 + '"\ndb 0\nn: db "Hi"\ndb 0\ns: prns [m]\nprns [n]');
    eq('second print clears the whole output area', outputText(), 'Hi');
    eq('last output cell cleared', memory.data[255], 0);

    run('jp s\nv: db 123\ns: prnd [v]');
    eq('prnd prints decimal', outputText(), '123');

    // --- pointers and jumps ---
    run('jp s\nv: db 0\np: db 2\nw: db 77\ns: ctp [p], 42');
    eq('ctp number stores through pointer', memory.data[V], 42);

    run('jp s\nv: db 0\np: db 2\nw: db 77\ns: ctp [p], [w]');
    eq('ctp address stores through pointer', memory.data[V], 77);

    run('jp s\nv: db 0\np: db 4\nw: db 77\ns: cfp [v], [p]');
    eq('cfp loads through pointer', memory.data[V], 77);

    run('jp s\nv: db 2\ns: cmp [v], 3\njo less\ncp [v], 99\nless:');
    eq('jo taken when first value is less', memory.data[V], 2);

    run('jp s\nv: db 4\ns: cmp [v], 3\njo less\ncp [v], 99\nless:');
    eq('jo not taken when first value is greater', memory.data[V], 99);

    // --- memory.copy handles overlap in both directions ---
    memory.reset();
    [1, 2, 3, 4].forEach(function (x, i) { memory.data[10 + i] = x; });
    memory.copy(12, 10, 4);
    eq('copy forward overlap', memory.data.slice(10, 16), [1, 2, 1, 2, 3, 4]);

    memory.reset();
    [1, 2, 3, 4].forEach(function (x, i) { memory.data[12 + i] = x; });
    memory.copy(10, 12, 4);
    eq('copy backward overlap', memory.data.slice(10, 14), [1, 2, 3, 4]);

    // --- bundled smoke program still runs ---
    eq('test.asm runs without fault', run(readFile('test.asm')), null);

    log('\n' + (total - failures) + '/' + total + ' passed');
    exit(failures ? 1 : 0);
})();
