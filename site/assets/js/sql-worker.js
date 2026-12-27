/* SQL motoru ayrı bir iş parçacığında: sql.js (SQLite, WebAssembly) + data/defter.db. Her sorgu taze kopyada çalışır. */
importScripts("../../vendor/sql.js/sql-wasm.js");
const LIMIT = 100;
const ready = Promise.all([
  initSqlJs({ locateFile: (f) => "../../vendor/sql.js/" + f }),
  fetch("../../data/defter.db").then((r) => { if (!r.ok) throw new Error("Veri yüklenemedi"); return r.arrayBuffer(); }),
]);
onmessage = async ({ data: { job, sql } }) => {
  let db, st;
  try {
    const [SQL, bytes] = await ready;
    db = new SQL.Database(new Uint8Array(bytes));
    const t = performance.now();
    st = db.prepare(sql);
    const rows = [];
    let more = false;
    while (st.step()) { if (rows.length === LIMIT) { more = true; break; } rows.push(st.get()); }
    postMessage({ job, cols: st.getColumnNames(), rows, more, ms: performance.now() - t });
  } catch (err) {
    postMessage({ job, error: "SQL hatası: " + err.message });
  } finally { st?.free(); db?.close(); }
};
