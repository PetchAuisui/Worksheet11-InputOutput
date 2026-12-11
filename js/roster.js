/* รวมรายการส่งงานเป็นนักเรียนรายคน: คะแนนที่ใช้คือการส่งครั้งแรกของ "ใบล่าสุด"
   - ส่งแก้ในใบเดิม ไม่เปลี่ยนคะแนน (เห็นผลตรวจแล้วจึงแก้)
   - เริ่มทำใบใหม่ คะแนนของใบใหม่ขึ้นแทน ใบก่อนหน้าเก็บไว้ใน old */
{
  const norm = s => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const byAt = (a, b) => String(a.at).localeCompare(String(b.at));

  function students(list) {
    const people = new Map(), got = new Set();
    for (const r of list) {
      const id = r.cid ? `${r.cid}#${r.attempt}` : r.id;
      if (id) { if (got.has(id)) continue; got.add(id); } // a resend after a lost reply can arrive twice
      const k = [norm(r.cls), norm(r.no), norm(r.name)].join('|');
      if (!people.has(k)) people.set(k, new Map());
      const sheets = people.get(k), c = r.cid || '';
      if (!sheets.has(c)) sheets.set(c, []);
      sheets.get(c).push(r);
    }
    return [...people.values()].map(sheets => {
      const all = [...sheets.values()].map(s => s.sort((a, b) => (a.attempt - b.attempt) || byAt(a, b)));
      all.sort((a, b) => byAt(a[0], b[0]));
      const cur = all[all.length - 1];
      return {
        f: cur[0],                                    // the score that counts
        fix: cur.length > 1 ? cur[cur.length - 1] : null, // latest correction of the same sheet
        sheet: cur,                                   // every submission of the latest sheet, in order
        old: all.slice(0, -1).map(s => s[0]),         // earlier sheets, oldest first
        n: all.reduce((t, s) => t + s.length, 0),
        last: all.flat().map(r => String(r.at)).sort().pop()
      };
    });
  }
  window.ROSTER = { students };
}
