import { describe, expect, it } from 'vitest';
import { medidasJpeg, pdfOcorrencia } from '../src/domain/pdfOcorrencia';

// cabeçalho mínimo de JPEG: SOI, APP0 curto e SOF0 com altura, largura e 3 cores
const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0, 0, 0xff, 0xd9]);
const texto = (b: Uint8Array) => Array.from(b, c => String.fromCharCode(c)).join('');

describe('PDF da ocorrência', () => {
  it('lê largura e altura do JPEG', () => {
    expect(medidasJpeg(jpeg(900, 600))).toEqual({ w: 900, h: 600, cores: 3 });
    expect(medidasJpeg(new Uint8Array([1, 2, 3]))).toBeNull();
  });
  it('põe todas as fotos e quebra a página quando não cabem', () => {
    const fotos = (n: number) => Array.from({ length: n }, (_, i) => ({ jpeg: jpeg(600, 900), legenda: `Foto ${i + 1}` }));
    const pdf = texto(pdfOcorrencia({
      titulo: 'Ocorrência na lavagem', subtitulo: 'Lavanderia Aurora', campos: [['Item', 'Tapete'], ['Lacre', '#0427']],
      problemas: ['Mancha'], obs: 'Mancha no canto', registro: 'Registrado por João', antes: fotos(4), depois: fotos(2), rodape: 'Casa Trama',
    }));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.match(/\/DCTDecode/g)).toHaveLength(6);
    expect(Number(pdf.match(/\/Count (\d+)/)![1])).toBeGreaterThan(1);
    expect(pdf).toContain('(Ocorr\xeancia na lavagem)');
  });
  it('usa os rótulos da entrega quando informados', () => {
    const pdf = texto(pdfOcorrencia({
      titulo: 'Ocorrência na entrega', subtitulo: 'Cliente', campos: [], problemas: ['Avaria no transporte'], obs: '', registro: 'Registrado por Rafael',
      antes: [], depois: [], rodape: 'Casa Trama', rotuloProblema: 'PROBLEMA NA ENTREGA AO CLIENTE', rotuloAntes: 'NA COLETA', rotuloDepois: 'NA ENTREGA',
    }));
    expect(pdf).toContain('(PROBLEMA NA ENTREGA AO CLIENTE)');
    expect(pdf).toContain('(NA ENTREGA \\(0\\))');
    expect(pdf).not.toContain('LAVAGEM');
  });
});
