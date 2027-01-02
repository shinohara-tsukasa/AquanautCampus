// Run with node --test tests/save-recovery.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(__dirname + "/../html/sys.js", "utf8");
const storage = fs.readFileSync(__dirname + "/../html/files.js", "utf8");
const flags = Array.from({length:80}, (_,i) => Number(i%3===0));
const registers = stats => [35,40,55,70,...stats,1,2,3,4,5,6,10,8,9];
const hex = n => n.toString(16).padStart(2,"0");
function legacy(stats) {
    return registers(stats).map(hex).join("") + flags.join("").match(/.{8}/g)
        .map(bits => hex(parseInt(bits,2))).join("");
}
function game(raw) {
    const data = new Map();
    const g = {reg:[], flg:[], SVF:[], data, closed:0, messages:[],
        localStorage:{getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v)},
        closefile:()=>g.closed++, alert:s=>g.messages.push(s),
        prompt:()=>{throw Error("unexpected prompt");}};
    vm.runInNewContext(storage + "\n" + source.slice(source.indexOf("function gamesave("),
        source.indexOf("function context()")),g);
    g.csave(0,"ac9",raw);
    return g;
}
for (const stats of [[150,255,1],[256,257,258],[150,257,32],[150,256,300],[300,10,20],[150,10,256]]) {
    test("old save → new save " + stats,()=>{
        const raw=legacy(stats), g=game(raw);
        g.prompt=msg=>msg.split("\n").find(line=>line.includes("探索 "+stats[0]+"　情報 "+stats[1]+"　把握 "+stats[2]))[0];
        assert.equal(g.gameload(9),true);
        assert.deepEqual(g.reg,registers(stats));
        assert.deepEqual(g.flg,flags);
        assert.equal(g.cload(0,"ac9"),raw);
        assert.equal(g.data.has("ac_recovery_9_"+raw),raw.length>52);
        g.gamesave(9);
        const next=game(g.cload(0,"ac9"));
        assert.equal(next.gameload(9),true);
        assert.deepEqual(next.reg,g.reg);
        assert.deepEqual(next.flg,flags);
        assert.deepEqual(next.messages,[]);
    });
}
test("unique recovery is automatic and backup survives overwrite",()=>{
    const raw=legacy([256,257,258]), g=game(raw);
    assert.equal(g.gameload(9),true);
    g.gamesave(9);
    assert.equal(g.data.get("ac_recovery_9_"+raw),raw);
});
test("cancel, invalid answer, failed backup and malformed saves preserve state",()=>{
    const raw=legacy([150,257,32]);
    for (const answer of [null,"","0","99","1"]) {
        const g=game(raw);
        g.prompt=()=>answer;
        g.localStorage.setItem=()=>{throw Error("quota");};
        assert.equal(g.gameload(9),false);
        assert.equal(g.closed,0);
        assert.deepEqual(g.reg,[]);
        assert.deepEqual(g.flg,[]);
        assert.equal(g.cload(0,"ac9"),raw);
    }
    const old=legacy([1,2,3]);
    for (const bad of [old.slice(1),old+":1,2",old+"!",old+"0000",old+":"+Array(16).fill(0).join(",")]) {
        const g=game(bad);
        assert.equal(g.gameload(9),false);
        assert.equal(g.closed,0);
    }
});
