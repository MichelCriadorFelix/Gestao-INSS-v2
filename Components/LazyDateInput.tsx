import React, { useEffect, useRef, useState } from 'react';

/** Data completa e plausível (AAAA-MM-DD, ano ≥ 1900). Durante a digitação o navegador passa por anos como 0002, 0020, 0202 e por "" (incompleto). */
export const isCommittableDate = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number(v.slice(0, 4)) >= 1900;

/**
 * <input type="date"> que só entrega o valor ao pai quando a data está COMPLETA. Antes, cada tecla do ano gravava um valor parcial
 * ("" ou 0002-…) e o pai trocava por "hoje" — o ano "voltava para 2026" e era impossível digitar 2027 (relato do Michel, 01/12/2026).
 * Enquanto o campo está em foco o rascunho é do próprio campo; ao sair com data incompleta, volta ao último valor válido.
 */
export function LazyDateInput({ value, onCommit, className, ...rest }: {
  value: string;
  onCommit: (v: string) => void;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [draft, setDraft] = useState(value || '');
  const focused = useRef(false);

  // Acompanha mudanças vindas de fora (ex.: gerar parcelas) — mas nunca atropela o que a pessoa está digitando.
  useEffect(() => {
    if (!focused.current) setDraft(value || '');
  }, [value]);

  return (
    <input
      {...rest}
      type="date"
      value={draft}
      className={className}
      onFocus={() => { focused.current = true; }}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        if (isCommittableDate(v) && v !== value) onCommit(v);
      }}
      onBlur={() => {
        focused.current = false;
        if (!isCommittableDate(draft)) setDraft(value || '');
      }}
    />
  );
}
