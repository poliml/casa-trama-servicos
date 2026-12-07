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
const coluna = (n: number): string => (n >= 26 ? coluna(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));

export interface OpcoesPlanilha {
  aba?: string;
  titulo?: string;      // linha 1, em destaque
  subtitulo?: string;   // linha 2, em cinza
  larguras?: number[];  // largura de cada coluna (em caracteres)
}

/**
 * Planilha de uma aba. A primeira linha de `linhas` é o cabeçalho: fica em negrito sobre fundo
 * terracota, congelada no topo e com filtro do Excel. Título e subtítulo opcionais vão acima.
 */
export function planilhaXlsx(linhas: (string | number)[][], opcoes: OpcoesPlanilha | string = {}): Uint8Array {
  const op: OpcoesPlanilha = typeof opcoes === 'string' ? { aba: opcoes } : opcoes;
  const aba = op.aba ?? 'Planilha';
  const ncol = Math.max(...linhas.map(l => l.length));
  const topo: { texto: string; estilo: number }[] = [];
  if (op.titulo) topo.push({ texto: op.titulo, estilo: 2 });
  if (op.subtitulo) topo.push({ texto: op.subtitulo, estilo: 3 });
  const desloc = topo.length ? topo.length + 1 : 0; // linha em branco entre o título e a tabela
  const linhaCab = desloc + 1;
  const larguras = Array.from({ length: ncol }, (_, c) => op.larguras?.[c]
    ?? Math.min(48, Math.max(10, ...linhas.map(l => String(l[c] ?? '').length + 2))));
  const celula = (ref: string, v: string | number, s: number) => typeof v === 'number'
    ? `<c r="${ref}" s="${s}"><v>${v}</v></c>`
    : `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const folha = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
    + `<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${linhaCab}" topLeftCell="A${linhaCab + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + '<sheetFormatPr defaultRowHeight="18"/>'
    + '<cols>' + larguras.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols><sheetData>'
    + topo.map((t, r) => `<row r="${r + 1}"${t.estilo === 2 ? ' ht="26" customHeight="1"' : ''}>${celula(`A${r + 1}`, t.texto, t.estilo)}</row>`).join('')
    + linhas.map((l, i) => {
      const r = desloc + i + 1, cab = i === 0, zebra = !cab && i % 2 === 0;
      return `<row r="${r}"${cab ? ' ht="24" customHeight="1"' : ''}>` + Array.from({ length: ncol }, (_, c) => celula(`${coluna(c)}${r}`, l[c] ?? '', cab ? 1 : zebra ? 5 : 4)).join('') + '</row>';
    }).join('')
    + '</sheetData>'
    + `<autoFilter ref="A${linhaCab}:${coluna(ncol - 1)}${desloc + linhas.length}"/>`
    + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>'
    + '</worksheet>';
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const borda = '<border><left/><right/><top/><bottom style="thin"><color rgb="FFD8CDBB"/></bottom><diagonal/></border>';
  const estilos = cab + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="4"><font><sz val="11"/><color rgb="FF2B2520"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF5E2B12"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF6B6158"/><name val="Calibri"/></font></fonts>'
    + '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC4683A"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF8F2E8"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${borda}</borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="6">'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
    + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  return zip([
    { nome: '[Content_Types].xml', texto: cab + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { nome: '_rels/.rels', texto: cab + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { nome: 'xl/workbook.xml', texto: cab + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(aba.replace(/[\\/?*[\]:]/g, '-').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xml(aba.replace(/[\\/?*[\]:]/g, '-').slice(0, 31)).replace(/'/g, "''")}'!$A$${linhaCab}:$${coluna(ncol - 1)}$${desloc + linhas.length}</definedName></definedNames></workbook>` },
    { nome: 'xl/_rels/workbook.xml.rels', texto: cab + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { nome: 'xl/styles.xml', texto: estilos },
    { nome: 'xl/worksheets/sheet1.xml', texto: folha },
  ]);
}

/** CSV no padrão do Excel brasileiro: separador ";" e UTF-8 com BOM (acentos abrem certos). */
export function csv(linhas: (string | number)[][]): Uint8Array {
  const campo = (v: string | number) => { const t = String(v); return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return new TextEncoder().encode('﻿' + linhas.map(l => l.map(campo).join(';')).join('\r\n') + '\r\n');
}

export interface ColunaPdf { nome: string; largura: number; alinhar?: 'direita' }
export interface OpcoesPdf {
  titulo: string;
  subtitulo?: string;
  resumo?: { rotulo: string; valor: string | number; destaque?: boolean }[];
  colunas: ColunaPdf[];
  linhas: (string | number)[][];
  /** Índices de linhas para pintar de terracota claro (ex.: itens atrasados). */
  realce?: (linha: (string | number)[]) => boolean;
  emitidoEm?: number;
}

// Cores do app em RGB de 0 a 1, para o PDF.
const rgb = (hex: string) => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const COR = { acento: rgb('#c4683a'), acentoClaro: rgb('#f6dfd0'), escuro: rgb('#2b2520'), mudo: rgb('#6b6158'), linha: rgb('#d8cdbb'), zebra: rgb('#f8f2e8'), fundoResumo: rgb('#f3eadb'), marrom: rgb('#5e2b12') };

// Largura dos caracteres da Helvetica (em milésimos da fonte), para cortar o texto sem estourar a coluna.
const LARG = (() => {
  const t: Record<string, number> = {};
  const grupos: [string, number][] = [
    ["ijl.,;:'|!/", 260], ['frtI()[]- ', 300], ['"*', 380], ['sczJ', 500], ['abdeghknopquvxyL0123456789$#_?', 556],
    ['FTZ', 611], ['ABEKPSVXY&', 667], ['CDHNRUw', 722], ['GOQ', 778], ['mM', 833], ['W', 944], ['@%', 900],
  ];
  for (const [cs, w] of grupos) for (const c of cs) t[c] = w;
  return t;
})();
const larguraTexto = (s: string, tam: number, negrito = false) =>
  [...s].reduce((soma, c) => soma + (LARG[c.normalize('NFD')[0]] ?? 556), 0) * tam / 1000 * (negrito ? 1.06 : 1);

/** Relatório em PDF (A4 paisagem) com cabeçalho da marca, quadros de resumo e tabela zebrada. */
export function relatorioPdf(op: OpcoesPdf): Uint8Array {
  // Helvetica do PDF usa WinAnsi: trocamos aspas e travessões pelos códigos dela; o resto fora do latim vira "?".
  const win: Record<string, string> = { '—': '\x97', '–': '\x96', '“': '\x93', '”': '\x94', '‘': '\x91', '’': '\x92', '…': '\x85', '•': '\x95' };
  const esc = (t: string | number) => String(t)
    .replace(/[—–“”‘’…•]/g, c => win[c])
    .replace(/[^\x20-\x7e\x85\x91-\x97\xa0-\xff]/g, '?')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const cabe = (t: string | number, larg: number, tam: number, negrito = false) => {
    let s = String(t);
    if (larguraTexto(s, tam, negrito) <= larg) return s;
    while (s.length > 1 && larguraTexto(s + '…', tam, negrito) > larg) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  };
  const W = 842, H = 595, M = 36, ALT = 19, TAM = 8.5;
  const larguraTotal = op.colunas.reduce((s, c) => s + c.largura, 0);
  const escala = Math.min(1, (W - 2 * M) / larguraTotal);
  const cols = op.colunas.map(c => ({ ...c, largura: c.largura * escala }));
  const xs: number[] = [];
  cols.reduce((x, c) => { xs.push(x); return x + c.largura; }, M);
  const fimTabela = M + cols.reduce((s, c) => s + c.largura, 0);
  const emitido = new Date(op.emitidoEm ?? Date.now());
  const p2 = (n: number) => String(n).padStart(2, '0');
  const emitidoTxt = `${p2(emitido.getDate())}/${p2(emitido.getMonth() + 1)}/${emitido.getFullYear()} às ${p2(emitido.getHours())}:${p2(emitido.getMinutes())}`;

  const paginas: string[] = [];
  let c = '', y = 0;
  const texto = (x: number, yy: number, tam: number, negrito: boolean, cor: string, t: string | number) => { c += `BT ${cor} rg /${negrito ? 'F2' : 'F1'} ${tam} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${esc(t)}) Tj ET\n`; };
  const textoDir = (xDir: number, yy: number, tam: number, negrito: boolean, cor: string, t: string) => texto(xDir - larguraTexto(t, tam, negrito), yy, tam, negrito, cor, t);
  const ret = (x: number, yy: number, w: number, h: number, cor: string) => { c += `${cor} rg ${x.toFixed(1)} ${yy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f\n`; };
  const cabecalhoTabela = () => {
    ret(M, y - ALT + 5, fimTabela - M, ALT + 2, COR.acento);
    cols.forEach((col, k) => {
      const t = cabe(col.nome, col.largura - 10, TAM, true);
      if (col.alinhar === 'direita') textoDir(xs[k] + col.largura - 6, y - 8, TAM, true, '1 1 1', t);
      else texto(xs[k] + 6, y - 8, TAM, true, '1 1 1', t);
    });
    y -= ALT + 2;
  };
  const novaPagina = (primeira: boolean) => {
    if (c) paginas.push(c);
    c = ''; y = H - M;
    ret(0, H - 8, W, 8, COR.acento); // faixa da marca no topo
    if (primeira) {
      texto(M, y - 8, 8, true, COR.acento, 'CASA TRAMA  ·  SERVIÇOS');
      texto(M, y - 32, 20, true, COR.escuro, op.titulo);
      y -= 50;
      if (op.subtitulo) { texto(M, y, 9.5, false, COR.mudo, op.subtitulo); y -= 20; }
      if (op.resumo?.length) {
        const n = op.resumo.length, gap = 10, w = (fimTabela - M - gap * (n - 1)) / n, h = 46;
        op.resumo.forEach((r, i) => {
          const x = M + i * (w + gap);
          ret(x, y - h, w, h, r.destaque ? COR.acentoClaro : COR.fundoResumo);
          ret(x, y - h, 3, h, r.destaque ? COR.acento : COR.linha);
          texto(x + 12, y - 22, 16, true, r.destaque ? COR.marrom : COR.escuro, String(r.valor));
          texto(x + 12, y - 37, 8, false, COR.mudo, cabe(r.rotulo, w - 20, 8));
        });
        y -= h + 18;
      }
    } else {
      texto(M, y - 8, 8, true, COR.acento, 'CASA TRAMA');
      texto(M + 62, y - 8, 8, false, COR.mudo, cabe(op.titulo, 400, 8));
      y -= 24;
    }
    cabecalhoTabela();
  };

  novaPagina(true);
  if (!op.linhas.length) { texto(M + 6, y - 12, 10, false, COR.mudo, 'Nenhum registro para os filtros escolhidos.'); y -= ALT; }
  op.linhas.forEach((l, i) => {
    if (y - ALT < M + 28) novaPagina(false);
    const realce = op.realce?.(l);
    if (realce) ret(M, y - ALT + 5, fimTabela - M, ALT, COR.acentoClaro);
    else if (i % 2 === 1) ret(M, y - ALT + 5, fimTabela - M, ALT, COR.zebra);
    l.forEach((v, k) => {
      if (!cols[k]) return;
      const t = cabe(v, cols[k].largura - 10, TAM);
      if (cols[k].alinhar === 'direita') textoDir(xs[k] + cols[k].largura - 6, y - 8, TAM, false, COR.escuro, t);
      else texto(xs[k] + 6, y - 8, TAM, false, COR.escuro, t);
    });
    y -= ALT;
  });
  c += `${COR.linha} RG 0.6 w ${M} ${(y + 5).toFixed(1)} m ${fimTabela.toFixed(1)} ${(y + 5).toFixed(1)} l S\n`;
  paginas.push(c);

  const objs: string[] = [];
  const add = (o: string) => { objs.push(o); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add(`<< /Title (${esc(op.titulo)}) /Producer (Casa Trama) /Creator (Casa Trama) >>`);
  const kids: string[] = [];
  paginas.forEach((conteudo, i) => {
    c = conteudo;
    c += `${COR.linha} RG 0.5 w ${M} ${M + 8} m ${W - M} ${M + 8} l S\n`;
    texto(M, M - 4, 7.5, false, COR.mudo, `Emitido em ${emitidoTxt}`);
    textoDir(W - M, M - 4, 7.5, false, COR.mudo, `Página ${i + 1} de ${paginas.length}`);
    const bytesLen = [...c].length;
    const cid = add(`<< /Length ${bytesLen} >>\nstream\n${c}endstream`);
    kids.push(`${add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`)} 0 R`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}

/** Atalho do formato antigo: título, subtítulo e tabela. */
export const tabelaPdf = (titulo: string, subtitulo: string, colunas: ColunaPdf[], linhas: (string | number)[][]) =>
  relatorioPdf({ titulo, subtitulo, colunas, linhas });

/** Faz o navegador baixar o arquivo. */
export function baixar(bytes: Uint8Array, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
