"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { definirMoedaDoNavegador, formatarMoeda, simboloMoeda, type Moeda } from "@/lib/moeda";

const MoedaContext = createContext<Moeda>("BRL");

// Fica no layout do local: todas as telas leem a moeda daqui.
export function MoedaProvider({ moeda, children }: { moeda: Moeda; children: ReactNode }) {
  // Os PDFs usam a moeda guardada no módulo (só no navegador).
  if (typeof window !== "undefined") definirMoedaDoNavegador(moeda);
  useEffect(() => definirMoedaDoNavegador(moeda), [moeda]);
  return <MoedaContext.Provider value={moeda}>{children}</MoedaContext.Provider>;
}

export function useMoeda() {
  const moeda = useContext(MoedaContext);
  return useMemo(
    () => ({
      moeda,
      simbolo: simboloMoeda(moeda),
      formatar: (valor: number) => formatarMoeda(valor, moeda),
      // Nulo/indefinido vira "—".
      formatarOuTraco: (valor: number | null | undefined) => (valor == null ? "—" : formatarMoeda(valor, moeda)),
      // Valor vindo de campo de texto ("1500.00").
      formatarTexto: (valor: string) => formatarMoeda(Number(valor) || 0, moeda),
    }),
    [moeda],
  );
}

// Símbolo da moeda do local para textos fixos (ex.: "Valor (R$)").
export function SimboloMoeda() {
  return <>{useMoeda().simbolo}</>;
}
