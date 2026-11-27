// Moeda de exibição do local (só símbolo e formato, sem conversão).
// BRL: "R$ 1.234,56". USD: "US$ 1,234.56".
export type Moeda = "BRL" | "USD";

export function simboloMoeda(moeda: Moeda) {
  return moeda === "USD" ? "US$" : "R$";
}

export function formatarMoeda(valor: number, moeda: Moeda) {
  if (moeda === "USD") {
    const numero = Math.abs(valor).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${valor < 0 ? "-" : ""}US$ ${numero}`;
  }
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Os PDFs são gerados no navegador a partir de funções soltas (fora dos
// componentes), então a moeda do local também fica guardada aqui. Quem
// define é o MoedaProvider, só no navegador.
let moedaDoNavegador: Moeda = "BRL";

export function definirMoedaDoNavegador(moeda: Moeda) {
  moedaDoNavegador = moeda;
}

export function moedaAtual() {
  return moedaDoNavegador;
}
