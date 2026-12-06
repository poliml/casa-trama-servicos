// Gera planilha Excel (.xlsx) e PDF sem bibliotecas externas, para funcionar offline.

const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) {
    c ^= b[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
};

/** Arquivo .zip sem compressão (é o que o formato .xlsx precisa). */
function zip(arquivos: { nome: string; texto: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const u16 = (n: number) => [n & 255, (n >> 8) & 255];
  const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let pos = 0;
  for (const a of arquivos) {
    const nome = enc.encode(a.nome), dados = enc.encode(a.texto), crc = crc32(dados), t = dados.length;
    const local = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(t), ...u32(t), ...u16(nome.length), ...u16(0)]);
    partes.push(local, nome, dados);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(t), ...u32(t), ...u16(nome.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(pos)]), nome);
    pos += local.length + nome.length + t;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(arquivos.length), ...u16(arquivos.length), ...u32(tamCentral), ...u32(pos), 0, 0]);
  const todas = [...partes, ...central, fim];
  const out = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of todas) { out.set(p, o); o += p.length; }
  return out;
}

const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const coluna = (n: number) => String.fromCharCode(65 + n);

/** Planilha de uma aba; a primeira linha vira cabeçalho em negrito. */
export function planilhaXlsx(linhas: (string | number)[][], aba = 'Planilha'): Uint8Array {
  const ncol = Math.max(...linhas.map(l => l.length));
  const folha = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + `<cols><col min="1" max="${ncol}" width="22" customWidth="1"/></cols><sheetData>`
    + linhas.map((l, r) => `<row r="${r + 1}">` + l.map((v, c) => typeof v === 'number'
      ? `<c r="${coluna(c)}${r + 1}"><v>${v}</v></c>`
      : `<c r="${coluna(c)}${r + 1}" t="inlineStr"${r === 0 ? ' s="1"' : ''}><is><t>${xml(v)}</t></is></c>`).join('') + '</row>').join('')
    + '</sheetData></worksheet>';
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    { nome: '[Content_Types].xml', texto: cab + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { nome: '_rels/.rels', texto: cab + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { nome: 'xl/workbook.xml', texto: cab + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(aba.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { nome: 'xl/_rels/workbook.xml.rels', texto: cab + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { nome: 'xl/styles.xml', texto: cab + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    { nome: 'xl/worksheets/sheet1.xml', texto: folha },
  ]);
}

/** PDF simples em A4 paisagem: título, subtítulo e tabela com colunas fixas. */
export function tabelaPdf(titulo: string, subtitulo: string, colunas: { nome: string; largura: number }[], linhas: (string | number)[][]): Uint8Array {
  const esc = (t: string | number) => String(t)
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?') // Helvetica do PDF só tem os caracteres latinos
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  // corta o texto para caber na coluna (aprox. 0,5 da altura da fonte por caractere)
  const cabe = (t: string | number, larg: number, tam: number) => { const s = String(t), max = Math.floor(larg / (tam * 0.52)); return s.length > max ? s.slice(0, Math.max(1, max - 3)) + '...' : s; };
  const W = 842, H = 595, M = 40, porPagina = 30;
  const xs: number[] = [];
  colunas.reduce((x, c) => { xs.push(x); return x + c.largura; }, M);
  const blocos: (string | number)[][][] = [];
  for (let i = 0; i < Math.max(1, linhas.length); i += porPagina) blocos.push(linhas.slice(i, i + porPagina));

  const objs: string[] = [];
  const add = (o: string) => { objs.push(o); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: string[] = [];
  blocos.forEach((bloco, pg) => {
    let y = H - M - 10, c = '';
    const texto = (x: number, tam: number, negrito: boolean, t: string | number) => { c += `BT /${negrito ? 'F2' : 'F1'} ${tam} Tf ${x} ${y} Td (${esc(t)}) Tj ET\n`; };
    if (pg === 0) {
      texto(M, 16, true, titulo); y -= 22;
      texto(M, 10, false, subtitulo); y -= 26;
    }
    colunas.forEach((col, k) => texto(xs[k], 10, true, cabe(col.nome, col.largura - 6, 10)));
    y -= 6; c += `${M} ${y} m ${W - M} ${y} l 0.6 w S\n`; y -= 14;
    for (const l of bloco) { l.forEach((v, k) => texto(xs[k], 10, false, cabe(v, colunas[k].largura - 6, 10))); y -= 16; }
    texto(W - M - 60, 8, false, `Página ${pg + 1} de ${blocos.length}`);
    const cid = add(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
    kids.push(`${add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`)} 0 R`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}

/** Faz o navegador baixar o arquivo. */
export function baixar(bytes: Uint8Array, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
