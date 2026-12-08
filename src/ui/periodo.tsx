import { PERIODOS, type Periodo } from '../domain/periodo';
import { Chips } from './comum';

/** Botões de período (Hoje, 7 dias, 30 dias…) com as datas livres em "Escolher datas". */
export function SeletorPeriodo({ rotulo, periodo, de, ate, aoMudar }: {
  rotulo: string; periodo: Periodo; de: string; ate: string; aoMudar: (periodo: Periodo, de: string, ate: string) => void;
}) {
  return (
    <div className="periodo">
      <span className="pequeno mudo">{rotulo}</span>
      <Chips<Periodo> rotulo="Período" opcoes={PERIODOS} valor={periodo} aoMudar={p => aoMudar(p, de, ate)} />
      {periodo === 'outro' && <div className="datas">
        <label><span className="pequeno mudo">De</span><input type="date" className="entrada" value={de} max={ate || undefined} onChange={e => aoMudar(periodo, e.target.value, ate)} aria-label="Data inicial" /></label>
        <label><span className="pequeno mudo">Até</span><input type="date" className="entrada" value={ate} min={de || undefined} onChange={e => aoMudar(periodo, de, e.target.value)} aria-label="Data final" /></label>
      </div>}
    </div>
  );
}
