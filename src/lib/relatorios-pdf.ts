// Os PDFs do PastoreioJS, com o mesmo conteúdo e visual dos PDFs do app
// Flutter (relatorio_movimentacoes_screen, relatorio_lotacao_areas_screen,
// relatorio_venda_pdf, relatorio_mortes_pdf) e o do Diário.
import { moedaAtual, simboloMoeda } from "@/lib/moeda";
import { RelatorioPdf, COR_VERDE, COR_VERMELHO, dataBr, hojeIso, reais, type LinhaPdf } from "@/lib/pdf";
import type {
  LinhaMovimentacao,
  LinhaVendaRelatorio,
  LotacaoArea,
  ResultadoSaidas,
  ResumoEspecie,
  TotalCategoriaLotacao,
  ValoresCiclo,
} from "@/lib/actions/relatorios";
import type { EventoDiario } from "@/lib/actions/diario";
import { rotulosTipoDiario } from "@/lib/diario-tipos";

export const rotulosEspecie = { bovino: "Bovino", ovino: "Ovino", equino: "Equino" } as const;

// Agrupa mantendo a ordem de chegada (os dados já vêm na ordem dos grupos
// cadastrados). Se ninguém tem grupo, fica tudo solto, sem linha de bloco,
// como no app; se alguns têm, os sem grupo viram o bloco "Sem grupo".
function porGrupo<T extends { grupo: string | null }>(itens: T[]): [string | null, T[]][] {
  const grupos = new Map<string | null, T[]>();
  for (const i of itens) {
    if (!grupos.has(i.grupo)) grupos.set(i.grupo, []);
    grupos.get(i.grupo)!.push(i);
  }
  const algumGrupo = Array.from(grupos.keys()).some((g) => g !== null);
  return Array.from(grupos.entries()).map(([g, lista]) => [g ?? (algumGrupo ? "Sem grupo" : null), lista]);
}

// Linhas de uma tabela de categorias com o bloco de cada grupo e o subtotal.
function linhasPorCategoria(itens: { categoria: string; grupo: string | null; total: number }[]) {
  const linhas: LinhaPdf[] = [];
  for (const [grupo, lista] of porGrupo(itens)) {
    if (grupo) linhas.push({ celulas: [grupo, String(lista.reduce((s, i) => s + i.total, 0))], estilo: "grupo" });
    for (const i of lista) linhas.push([grupo ? `   ${i.categoria}` : i.categoria, String(i.total)]);
  }
  return linhas;
}

function comSinal(v: number) {
  return `${v > 0 ? "+" : ""}${v}`;
}

// ---------------------------------------------------------------------------
// Resumo de Movimentações (paisagem)

const colunasMov: { rotulo: string; valor: (l: LinhaMovimentacao) => number; sinal?: boolean }[] = [
  { rotulo: "Est. Inicial", valor: (l) => l.estoqueInicial },
  { rotulo: "Compra", valor: (l) => l.compra },
  { rotulo: "Nascim.", valor: (l) => l.nascimento },
  { rotulo: "Transf. E.", valor: (l) => l.transferenciaEntrada },
  { rotulo: "Entr. Cat.", valor: (l) => l.entradaCategoria },
  { rotulo: "Venda", valor: (l) => l.venda },
  { rotulo: "Transf. S.", valor: (l) => l.transferenciaSaida },
  { rotulo: "Morte", valor: (l) => l.morte },
  { rotulo: "Saída Cat.", valor: (l) => l.saidaCategoria },
  { rotulo: "Consumo", valor: (l) => l.consumo },
  { rotulo: "Furto", valor: (l) => l.furto },
  { rotulo: "Acerto", valor: (l) => l.acertoContagem, sinal: true },
  { rotulo: "Est. Atual", valor: (l) => l.estoqueAtual },
];

// Número sem o símbolo (a moeda vai escrita acima da tabela, que tem muitas
// colunas).
function semSimbolo(v: number) {
  return v.toLocaleString(moedaAtual() === "USD" ? "en-US" : "pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// Unitário médio e total de uma ou mais categorias. A média é só entre os
// animais com valor lançado — os sem valor não puxam pra baixo.
function unitarioETotal(linhas: LinhaMovimentacao[], campo: "inicial" | "atual") {
  const valor = linhas.reduce((t, l) => t + (l[campo]?.valor ?? 0), 0);
  const cabecas = linhas.reduce((t, l) => t + (l[campo] ? l[campo].cabecas - l[campo].semValor : 0), 0);
  return valor === 0 || cabecas === 0 ? ["-", "-"] : [semSimbolo(valor / cabecas), semSimbolo(valor)];
}

// Células de uma linha (uma categoria, um grupo ou o total): as cabeças e,
// com valores, o unitário e o total ao lado do estoque inicial e do atual.
function celulasMov(linhas: LinhaMovimentacao[], mostrarValores: boolean) {
  const cabecas = colunasMov.map((c) => {
    const s = linhas.reduce((t, l) => t + c.valor(l), 0);
    return c.sinal ? comSinal(s) : String(s);
  });
  if (!mostrarValores) return cabecas;
  return [
    cabecas[0],
    ...unitarioETotal(linhas, "inicial"),
    ...cabecas.slice(1),
    ...unitarioETotal(linhas, "atual"),
  ];
}

export async function gerarPdfMovimentacoes(
  localNome: string,
  cicloNome: string,
  dataFim: string,
  especies: ResumoEspecie[],
  mostrarValores = false,
  cicloFim: string | null = null,
  mostrarResultados = false,
) {
  const pdf = await RelatorioPdf.criar("paisagem");
  pdf.titulo(`${localNome} - Resumo de Movimentações em ${dataBr(dataFim)}. Ciclo ${cicloNome}`);
  // Ciclo ativo: o valor final por categoria é o de hoje (numa data passada,
  // avisa). Ciclo encerrado: é o do fechamento.
  const valorDeHoje = !cicloFim && dataFim < hojeIso();
  const rotulos = colunasMov.map((c) => c.rotulo);
  const cabecalho = mostrarValores
    ? [
        "Categoria",
        rotulos[0],
        "Unit. Inicial",
        "Valor Inicial",
        ...rotulos.slice(1),
        cicloFim ? "Unit. Final" : valorDeHoje ? "Unit. (hoje)" : "Unit. Atual",
        cicloFim ? "Valor Final" : valorDeHoje ? "Valor (hoje)" : "Valor Atual",
      ]
    : ["Categoria", ...rotulos];

  for (const e of especies) {
    pdf.secao(rotulosEspecie[e.especie]);
    if (mostrarValores) {
      pdf.texto(`Valores em ${simboloMoeda(moedaAtual())}. Unitário = média por cabeça.`, { tamanho: 7 });
    }
    const linhas: LinhaPdf[] = [];
    for (const [grupo, itens] of porGrupo(e.linhas)) {
      if (grupo) linhas.push({ celulas: [grupo, ...celulasMov(itens, mostrarValores)], estilo: "grupo" });
      for (const l of itens) {
        linhas.push([grupo ? `   ${l.categoria}` : l.categoria, ...celulasMov([l], mostrarValores)]);
      }
    }
    pdf.tabela({
      cabecalho,
      linhas,
      rodape: [["Total", ...celulasMov(e.linhas, mostrarValores)]],
      larguras: mostrarValores
        ? [104, 34, 43, 56, 36, 36, 34, 34, 34, 34, 34, 34, 39, 34, 34, 34, 43, 56]
        : [2.8, 1.2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.2],
      direita: cabecalho.slice(1).map((_, i) => i + 1),
      ...(mostrarValores ? { tamanhoFonte: 7, folgaLateral: 2 } : {}),
    });
    if (mostrarValores) avisosValores(pdf, e, valorDeHoje, cicloFim);
    if (mostrarValores && e.valores && temMovimentoValor(e.valores)) {
      pdf.espaco(6);
      blocoValores(pdf, e.valores);
    }
    if (mostrarValores && mostrarResultados) {
      pdf.espaco(6);
      blocoResultado(pdf, e);
    }
    pdf.espaco(12);
  }

  pdf.salvar(`Resumo de Movimentações - ${localNome} - ${dataFim}.pdf`);
}

function avisosValores(pdf: RelatorioPdf, e: ResumoEspecie, valorDeHoje: boolean, cicloFim: string | null) {
  if (valorDeHoje) {
    pdf.texto("Valor por categoria do rebanho de hoje (a data do relatório é anterior).", { tamanho: 7 });
  }
  if (cicloFim) {
    pdf.texto(`Valor final por categoria: fechamento do ciclo em ${dataBr(cicloFim)}.`, { tamanho: 7 });
  }
  const semValor = (campo: "inicial" | "atual") => e.linhas.reduce((t, l) => t + (l[campo]?.semValor ?? 0), 0);
  const faltando = [
    semValor("inicial") > 0 ? `${semValor("inicial")} no estoque inicial` : null,
    semValor("atual") > 0 ? `${semValor("atual")} ${cicloFim ? "no fechamento" : "no rebanho de hoje"}` : null,
  ].filter(Boolean);
  if (faltando.length) {
    pdf.texto(`Animais sem valor lançado (fora da média e do valor total): ${faltando.join(" e ")}.`, { tamanho: 7 });
  }
  if (e.linhas.some((l) => l.inicial === null)) {
    pdf.texto("Este ciclo não tem o valor inicial por categoria guardado.", { tamanho: 7 });
  } else if (e.valores) {
    const soma = e.linhas.reduce((t, l) => t + (l.inicial?.valor ?? 0), 0);
    if (Math.abs(soma - e.valores.valorInicial) >= 0.01) {
      pdf.texto(
        `A soma do valor inicial por categoria difere do valor de abertura do ciclo em ${reais(soma - e.valores.valorInicial)}.`,
        { tamanho: 7, cor: COR_VERMELHO },
      );
    }
  }
}

function temMovimentoValor(v: ValoresCiclo) {
  return v.valorInicial !== 0 || v.valorFinal !== 0 || v.saidas !== 0 || v.entradasAdquiridas !== 0;
}

// Reconciliação de valor embaixo da tabela de cabeças: tudo que muda o
// estoque fica dentro da conta; o resultado das saídas é outro bloco.
function blocoValores(pdf: RelatorioPdf, v: ValoresCiclo) {
  const largura = 300;
  pdf.secao("Movimentação de valores", 10);
  const linhas: LinhaPdf[] = [
    ["Valor inicial do ciclo", reais(v.valorInicial)],
    ["(+) Entradas adquiridas", reais(v.entradasAdquiridas)],
    ["(+) Valorização orgânica", reais(v.valorizacaoOrganica)],
  ];
  if (v.valorizacaoOrganica !== 0) {
    linhas.push(["      nascimentos", reais(v.nascimentos)]);
    linhas.push(["      reavaliação do rebanho", reais(v.reavaliacao)]);
  }
  linhas.push(["(-) Saídas, pelo valor de estoque", "-" + reais(v.saidas)]);
  linhas.push({ celulas: ["= Valor final do rebanho", reais(v.valorFinal)], estilo: "grupo" });
  pdf.tabela({ linhas, larguras: [2.4, 1], direita: [1], largura, tamanhoFonte: 9 });
  pdf.texto(`Saldo (final - inicial): ${reais(v.saldo)}`, { negrito: true, cor: v.saldo < 0 ? COR_VERMELHO : COR_VERDE });

  if (Math.abs(v.diferencaNaoExplicada) >= 0.01)
    pdf.texto(`Diferença não explicada: ${reais(v.diferencaNaoExplicada)}`, { tamanho: 8, cor: COR_VERMELHO });
}

// Soma o resultado de várias categorias (grupo ou total).
function somarResultados(itens: (ResultadoSaidas | null)[]): ResultadoSaidas | null {
  let soma: ResultadoSaidas | null = null;
  for (const r of itens) {
    if (!r) continue;
    if (!soma) soma = { ...r };
    else for (const k of Object.keys(r) as (keyof ResultadoSaidas)[]) soma[k] += r[k];
  }
  return soma;
}

// Resultado = vendas (recebido - estoque) - estoque que saiu sem receita.
function resultadoLiquido(r: ResultadoSaidas) {
  return r.vendaRecebido - r.vendaEstoque - r.morteValor - r.consumoValor - r.furtoValor;
}

function celulasResultado(r: ResultadoSaidas | null) {
  if (!r) return Array(11).fill("-");
  const num = (v: number) => (v === 0 ? "-" : semSimbolo(v));
  const vendas = r.vendaRecebido - r.vendaEstoque;
  return [
    String(r.vendaCabecas),
    num(r.vendaEstoque),
    num(r.vendaRecebido) + (r.vendaPrevistos ? "*" : ""),
    num(vendas),
    String(r.morteCabecas),
    num(r.morteValor),
    String(r.consumoCabecas),
    num(r.consumoValor),
    String(r.furtoCabecas),
    num(r.furtoValor),
    num(resultadoLiquido(r)),
  ];
}

// Resultado sobre o que saiu, por categoria: vendas pelo recebido contra o
// valor de estoque; mortes, consumo e furto pelo valor de estoque.
function blocoResultado(pdf: RelatorioPdf, e: ResumoEspecie) {
  const comSaida = e.linhas.filter(
    (l) => l.resultado && (l.resultado.vendaCabecas || l.resultado.morteCabecas || l.resultado.consumoCabecas || l.resultado.furtoCabecas),
  );
  pdf.secao("Resultado sobre o que saiu", 10);
  if (comSaida.length === 0) {
    pdf.texto("Nenhuma venda, morte, consumo ou furto no período.", { tamanho: 8 });
    return;
  }
  const linhas: LinhaPdf[] = [];
  for (const [grupo, itens] of porGrupo(comSaida)) {
    if (grupo) linhas.push({ celulas: [grupo, ...celulasResultado(somarResultados(itens.map((l) => l.resultado)))], estilo: "grupo" });
    for (const l of itens) linhas.push([grupo ? `   ${l.categoria}` : l.categoria, ...celulasResultado(l.resultado)]);
  }
  const total = somarResultados(comSaida.map((l) => l.resultado))!;
  pdf.tabela({
    cabecalho: [
      "Categoria",
      "Vendas",
      "Estoque",
      "Recebido",
      "Res. Vendas",
      "Mortes",
      "Estoque",
      "Consumo",
      "Estoque",
      "Furto",
      "Estoque",
      "Resultado",
    ],
    linhas,
    rodape: [["Total", ...celulasResultado(total)]],
    larguras: [2.6, 0.9, 1.4, 1.4, 1.4, 0.9, 1.3, 0.9, 1.3, 0.9, 1.3, 1.5],
    direita: Array.from({ length: 11 }, (_, i) => i + 1),
    tamanhoFonte: 7,
    folgaLateral: 2,
  });
  const liquido = resultadoLiquido(total);
  pdf.texto(`Resultado: ${reais(liquido)}`, { negrito: true, cor: liquido < 0 ? COR_VERMELHO : COR_VERDE });
  pdf.texto(
    "Resultado = recebido nas vendas - valor de estoque dos vendidos - valor de estoque das mortes, consumo e furtos.",
    { tamanho: 7 },
  );
  if (total.vendaPrevistos > 0) {
    pdf.texto(`* ${total.vendaPrevistos} vendido(s) pelo valor previsto (sem valor definitivo ainda).`, { tamanho: 7 });
  }
  if (total.vendaSemPreco > 0) {
    pdf.texto(`${total.vendaSemPreco} vendido(s) sem preço lançado: ficam fora do estoque, do recebido e do resultado.`, {
      tamanho: 7,
    });
  }
  if (e.valores && e.valores.lucroTransferencias !== 0) {
    pdf.texto(`Lucro sobre transferências (fora do resultado): ${reais(e.valores.lucroTransferencias)}`, { tamanho: 7 });
  }
}

// ---------------------------------------------------------------------------
// Lotação por Área (retrato)

export async function gerarPdfLotacao(
  localNome: string,
  especies: (keyof typeof rotulosEspecie)[],
  areas: LotacaoArea[],
  totais: TotalCategoriaLotacao[] = [],
  mostrarValores = false,
) {
  const pdf = await RelatorioPdf.criar("retrato");
  const hoje = new Date().toLocaleDateString("pt-BR");
  pdf.titulo(`${localNome} - Lotação por Área em ${hoje}`, `Espécies: ${especies.map((e) => rotulosEspecie[e]).join(", ")}`);

  if (areas.length === 0) pdf.texto("Nenhuma área com animais na seleção.");

  const blocos = porGrupo(areas);
  const comGrupos = blocos.some(([g]) => g !== null);

  // Com grupos de áreas: primeiro um quadro com o total de cada grupo.
  if (comGrupos) {
    pdf.secao("Resumo por grupo de áreas", 10);
    pdf.tabela({
      cabecalho: ["Grupo", "Áreas", "Animais"],
      linhas: blocos.map(([g, lista]) => [g ?? "Sem grupo", String(lista.length), String(lista.reduce((s, a) => s + a.total, 0))]),
      rodape: [["Total", String(areas.length), String(areas.reduce((s, a) => s + a.total, 0))]],
      larguras: [3, 1, 1],
      direita: [1, 2],
      tamanhoFonte: 9,
    });
    pdf.espaco(14);
  }

  for (const [grupo, lista] of blocos) {
    if (grupo && lista.length === 1) {
      // Grupo de uma área só: o consolidado seria igual à tabela da área.
      pdf.garantirEspaco(60);
      pdf.secao(grupo, 11);
    } else if (grupo) {
      // Cabeçalho do grupo: o consolidado das áreas dele, por categoria.
      const somadas = new Map<string, { categoria: string; grupo: string | null; total: number }>();
      for (const a of lista)
        for (const i of a.itens) {
          const atual = somadas.get(i.categoria) ?? { ...i, total: 0 };
          atual.total += i.total;
          somadas.set(i.categoria, atual);
        }
      const total = lista.reduce((s, a) => s + a.total, 0);
      pdf.garantirEspaco(80);
      pdf.secao(`${grupo} - ${total} animais em ${lista.length} área(s)`, 11);
      pdf.tabela({
        linhas: [
          { celulas: [`Total do grupo ${grupo}`, String(total)], estilo: "total" },
          ...(somadas.size ? linhasPorCategoria(Array.from(somadas.values())) : [["Sem animais.", ""]]),
        ],
        larguras: [4, 1],
        direita: [1],
        tamanhoFonte: 9,
      });
      pdf.espaco(10);
    }

    for (const area of lista) {
      const linhas = linhasPorCategoria(area.itens);
      pdf.garantirEspaco(60);
      pdf.tabela({
        // A faixa da área no topo, como no app (escura, nome e total).
        linhas: [
          { celulas: [area.areaNome, String(area.total)], estilo: "total" },
          ...(linhas.length ? linhas : [["Sem animais.", ""]]),
        ],
        larguras: [4, 1],
        direita: [1],
        tamanhoFonte: 9,
      });
      pdf.espaco(12);
    }
  }

  // Fechamento: quantidade (e valor) por categoria somando todas as áreas.
  if (totais.length > 0) {
    const comValor = mostrarValores && totais.some((t) => t.valor != null);
    const linhas: LinhaPdf[] = [];
    for (const [grupo, lista] of porGrupo(totais)) {
      if (grupo) {
        const qtd = lista.reduce((s, t) => s + t.total, 0);
        const valor = lista.reduce((s, t) => s + (t.valor ?? 0), 0);
        linhas.push({ celulas: [grupo, String(qtd), ...(comValor ? [reais(valor)] : [])], estilo: "grupo" });
      }
      for (const t of lista) {
        linhas.push([
          grupo ? `   ${t.categoria}` : t.categoria,
          String(t.total),
          ...(comValor ? [reais(t.valor ?? 0)] : []),
        ]);
      }
    }
    const qtdTotal = totais.reduce((s, t) => s + t.total, 0);
    const valorTotal = totais.reduce((s, t) => s + (t.valor ?? 0), 0);
    pdf.garantirEspaco(80);
    pdf.secao("Total por categoria", 11);
    pdf.tabela({
      cabecalho: ["Categoria", "Quantidade", ...(comValor ? ["Valor total"] : [])],
      linhas,
      rodape: [["Total da propriedade", String(qtdTotal), ...(comValor ? [reais(valorTotal)] : [])]],
      larguras: comValor ? [3, 1, 1.6] : [4, 1],
      direita: comValor ? [1, 2] : [1],
      tamanhoFonte: 9,
    });
    if (comValor && qtdTotal > 0) {
      pdf.texto(`Valor médio por cabeça: ${reais(valorTotal / qtdTotal)}`, { tamanho: 8 });
    }
  }

  pdf.salvar(`Lotação por Área - ${localNome}.pdf`);
}

// ---------------------------------------------------------------------------
// Relatório de Vendas (paisagem): todas as vendas do período, por data ou
// agrupadas por categoria, com o resumo por categoria no fim.

type SomaVendas = { cabecas: number; peso: number; cabecasComPeso: number; valor: number };

function somarVendas(linhas: SomaVendas[]): SomaVendas {
  return linhas.reduce(
    (t, l) => ({
      cabecas: t.cabecas + l.cabecas,
      peso: t.peso + l.peso,
      cabecasComPeso: t.cabecasComPeso + l.cabecasComPeso,
      valor: t.valor + l.valor,
    }),
    { cabecas: 0, peso: 0, cabecasComPeso: 0, valor: 0 },
  );
}

// Cabeças | peso médio | preço médio por kg | valor médio por cabeça | total.
// O preço por kg só usa o peso de quem tem peso; sem peso nenhum, "-".
function numerosVenda(s: SomaVendas) {
  const pesoMedio = s.cabecasComPeso ? s.peso / s.cabecasComPeso : null;
  const valorComPeso = s.cabecasComPeso === s.cabecas ? s.valor : null;
  return [
    String(s.cabecas),
    pesoMedio != null ? kg(pesoMedio) : "-",
    valorComPeso != null && s.peso > 0 ? reais(valorComPeso / s.peso) : "-",
    reais(s.cabecas ? s.valor / s.cabecas : 0),
    reais(s.valor),
  ];
}

function ordemCategoria(a: LinhaVendaRelatorio, b: LinhaVendaRelatorio) {
  return (
    a.especie.localeCompare(b.especie) ||
    a.ordemCategoria - b.ordemCategoria ||
    a.categoria.localeCompare(b.categoria, "pt-BR")
  );
}

export async function gerarPdfRelatorioVendas(
  localNome: string,
  de: string,
  ate: string,
  especies: (keyof typeof rotulosEspecie)[],
  ordenarPor: "data" | "categoria",
  linhas: LinhaVendaRelatorio[],
) {
  const pdf = await RelatorioPdf.criar("paisagem");
  pdf.titulo(
    `${localNome} - Relatório de Vendas de ${dataBr(de)} a ${dataBr(ate)}`,
    `Espécies: ${especies.map((e) => rotulosEspecie[e]).join(", ")} - ordenado por ${ordenarPor}`,
  );
  if (linhas.length === 0) {
    pdf.texto("Nenhuma venda no período.");
    pdf.salvar(`Relatório de Vendas - ${localNome} - ${de} a ${ate}.pdf`);
    return;
  }

  const variasEspecies = new Set(linhas.map((l) => l.especie)).size > 1;
  const nomeCategoria = (l: LinhaVendaRelatorio) =>
    variasEspecies ? `${l.categoria} (${rotulosEspecie[l.especie]})` : l.categoria;
  const vendaDe = (l: LinhaVendaRelatorio) => [l.descricao, l.comprador].filter(Boolean).join(" - ") || "-";
  const marca = (l: LinhaVendaRelatorio) => (l.previstos > 0 ? " *" : "");
  const numeros = ["Cabeças", "Peso médio", `Preço (${simboloMoeda(moedaAtual())}/kg)`, "Valor médio", "Valor total"];
  const total = somarVendas(linhas);
  const corpo: LinhaPdf[] = [];

  if (ordenarPor === "data") {
    const ordenadas = [...linhas].sort((a, b) => a.data.localeCompare(b.data) || a.vendaId.localeCompare(b.vendaId) || ordemCategoria(a, b));
    let anterior = "";
    for (const l of ordenadas) {
      // Data e venda só na primeira linha de cada venda.
      const nova = l.vendaId !== anterior;
      anterior = l.vendaId;
      corpo.push([nova ? dataBr(l.data) : "", nova ? vendaDe(l) : "", nomeCategoria(l) + marca(l), ...numerosVenda(l)]);
    }
    pdf.tabela({
      cabecalho: ["Data", "Venda / Comprador", "Categoria", ...numeros],
      linhas: corpo,
      rodape: [["Total", `${new Set(linhas.map((l) => l.vendaId)).size} venda(s)`, "", ...numerosVenda(total)]],
      larguras: [0.8, 2.6, 1.9, 0.8, 1, 1, 1.1, 1.3],
      direita: [3, 4, 5, 6, 7],
    });
  } else {
    const porCategoria = new Map<string, LinhaVendaRelatorio[]>();
    for (const l of [...linhas].sort(ordemCategoria)) {
      const chave = nomeCategoria(l);
      if (!porCategoria.has(chave)) porCategoria.set(chave, []);
      porCategoria.get(chave)!.push(l);
    }
    for (const [categoria, lista] of porCategoria) {
      corpo.push({ celulas: [categoria, "", ...numerosVenda(somarVendas(lista))], estilo: "grupo" });
      for (const l of lista.sort((a, b) => a.data.localeCompare(b.data))) {
        corpo.push([`   ${dataBr(l.data)}${marca(l)}`, vendaDe(l), ...numerosVenda(l)]);
      }
    }
    pdf.tabela({
      cabecalho: ["Categoria / Data", "Venda / Comprador", ...numeros],
      linhas: corpo,
      rodape: [["Total", "", ...numerosVenda(total)]],
      larguras: [2, 3, 0.8, 1, 1, 1.1, 1.3],
      direita: [2, 3, 4, 5, 6],
    });
  }

  // Resumo por categoria (na ordem por data ele não aparece na tabela).
  if (ordenarPor === "data") {
    const porCategoria = new Map<string, LinhaVendaRelatorio[]>();
    for (const l of [...linhas].sort(ordemCategoria)) {
      const chave = nomeCategoria(l);
      if (!porCategoria.has(chave)) porCategoria.set(chave, []);
      porCategoria.get(chave)!.push(l);
    }
    pdf.espaco(14);
    pdf.secao("Resumo por categoria", 11);
    pdf.tabela({
      cabecalho: ["Categoria", ...numeros],
      linhas: [...porCategoria].map(([categoria, lista]) => [categoria, ...numerosVenda(somarVendas(lista))]),
      rodape: [["Total", ...numerosVenda(total)]],
      larguras: [3, 0.8, 1, 1, 1.1, 1.3],
      direita: [1, 2, 3, 4, 5],
    });
  }

  const previstos = linhas.reduce((t, l) => t + l.previstos, 0);
  const semValor = linhas.reduce((t, l) => t + l.semValor, 0);
  pdf.espaco(4);
  if (previstos > 0) {
    pdf.texto(`* ${previstos} cabeça(s) a rendimento ainda pelo valor previsto (sem valor definitivo).`, { tamanho: 7 });
  }
  if (semValor > 0) pdf.texto(`${semValor} cabeça(s) sem valor lançado (contam zero).`, { tamanho: 7 });
  pdf.texto("Preço por kg só quando todos os animais da linha têm peso.", { tamanho: 7 });

  pdf.salvar(`Relatório de Vendas - ${localNome} - ${de} a ${ate}.pdf`);
}

// ---------------------------------------------------------------------------
// Venda (retrato)

export type VendaPdf = {
  data: string;
  descricao: string | null;
  comprador: string | null;
  prazo_recebimento: string | null;
  responsavel: string | null;
  observacoes: string | null;
  animais: {
    identificacao: string;
    categoria_descricao: string;
    peso_venda: number | null;
    valor_venda_previsto: number | null;
    valor_venda_definitivo: number | null;
  }[];
};

function kg(v: number) {
  return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
}

export async function gerarPdfVenda(localNome: string, venda: VendaPdf) {
  const pdf = await RelatorioPdf.criar("retrato");
  pdf.titulo(`${localNome} - Venda`, [venda.descricao, dataBr(venda.data)].filter(Boolean).join(" - "));

  const itens = venda.animais.map((a) => ({ ...a, valor: a.valor_venda_definitivo ?? a.valor_venda_previsto }));
  const total = itens.length;
  const comPeso = itens.filter((i) => i.peso_venda != null);
  const pesoTotal = comPeso.reduce((s, i) => s + i.peso_venda!, 0);
  const pesoMedio = comPeso.length ? pesoTotal / comPeso.length : null;
  const valorTotal = itens.reduce((s, i) => s + (i.valor ?? 0), 0);
  const valorMedio = total ? valorTotal / total : 0;

  pdf.tabela({
    linhas: [
      ["Descrição", venda.descricao ?? "-"],
      ["Comprador", venda.comprador ?? "-"],
      ["Data de carregamento", dataBr(venda.data)],
      ["Data de vencimento", venda.prazo_recebimento ? dataBr(venda.prazo_recebimento) : "-"],
      ["Responsável", venda.responsavel ?? "-"],
      ["Observações", venda.observacoes ?? "-"],
    ],
    larguras: [1.3, 2.5],
    negrito: [0],
  });

  // Por categoria: "preço" é por kg (o que se negocia), "valor" é por cabeça.
  const porCategoria = new Map<string, { qtd: number; peso: number; nPeso: number; valor: number }>();
  for (const i of itens) {
    const c = porCategoria.get(i.categoria_descricao) ?? { qtd: 0, peso: 0, nPeso: 0, valor: 0 };
    c.qtd++;
    if (i.peso_venda != null) {
      c.peso += i.peso_venda;
      c.nPeso++;
    }
    c.valor += i.valor ?? 0;
    porCategoria.set(i.categoria_descricao, c);
  }
  pdf.espaco(14);
  pdf.secao("Por categoria");
  pdf.tabela({
    cabecalho: ["Categoria", "Qtd", "Peso médio", `Preço médio (${simboloMoeda(moedaAtual())}/kg)`, "Valor médio/animal", "Valor total"],
    linhas: Array.from(porCategoria.entries())
      .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
      .map(([cat, c]) => [
        cat,
        String(c.qtd),
        c.nPeso ? kg(c.peso / c.nPeso) : "-",
        c.peso > 0 ? reais(c.valor / c.peso) : "-",
        reais(c.qtd ? c.valor / c.qtd : 0),
        reais(c.valor),
      ]),
    rodape: [
      [
        "Total da venda",
        String(total),
        pesoMedio != null ? kg(pesoMedio) : "-",
        pesoTotal > 0 ? reais(valorTotal / pesoTotal) : "-",
        reais(valorMedio),
        reais(valorTotal),
      ],
    ],
    larguras: [2, 1, 1.2, 1.2, 1.3, 1.4],
  });

  // Animais: quem tem a mesma categoria+peso+valor vira uma linha só (a pista
  // que sobrou de "foi lançado em lote"), com peso e valor somados.
  const grupos = new Map<string, typeof itens>();
  for (const i of itens) {
    const chave = `${i.categoria_descricao}|${i.peso_venda}|${i.valor}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(i);
  }
  const listaGrupos = Array.from(grupos.values()).sort((a, b) => {
    const c = a[0].categoria_descricao.localeCompare(b[0].categoria_descricao, "pt-BR");
    return c !== 0 ? c : (b[0].valor ?? 0) - (a[0].valor ?? 0);
  });
  pdf.espaco(14);
  pdf.secao("Animais vendidos");
  pdf.tabela({
    cabecalho: ["Identificação", "Categoria", "Peso", "Valor"],
    linhas: listaGrupos.map((g) => [
      g.length === 1 ? g[0].identificacao : `${g.length} animais`,
      g[0].categoria_descricao,
      g[0].peso_venda != null ? kg(g[0].peso_venda * g.length) : "-",
      g[0].valor != null ? reais(g[0].valor * g.length) : "-",
    ]),
    rodape: [
      ["Total", `${total} animal(is)`, pesoTotal > 0 ? kg(pesoTotal) : "-", reais(valorTotal)],
      ["Média por animal", "-", pesoMedio != null ? kg(pesoMedio) : "-", reais(valorMedio)],
    ],
    larguras: [2.2, 1.6, 1, 1.2],
  });

  pdf.salvar(`Venda - ${venda.descricao ?? "sem descrição"} - ${venda.data}.pdf`);
}

// ---------------------------------------------------------------------------
// Mortes (paisagem): os dois resumos e a listagem, no recorte da tela.

export type MortePdf = {
  data: string;
  quantidade: number;
  categoria: string;
  valor: number | null;
  causa: string;
  area: string;
  responsavel: string | null;
  tratada: boolean | null;
  observacoes: string | null;
};

export async function gerarPdfMortes(
  localNome: string,
  subtitulo: string,
  mortes: MortePdf[],
  porCategoria: { rotulo: string; quantidade: number }[],
  porCausa: { rotulo: string; quantidade: number }[],
) {
  const pdf = await RelatorioPdf.criar("paisagem");
  pdf.titulo(`${localNome} - Mortes e Baixas`, subtitulo);

  const resumo = (linhas: { rotulo: string; quantidade: number }[]) => ({
    cabecalho: ["Descrição", "Qtd"],
    linhas: linhas.map((l) => [l.rotulo, String(l.quantidade)]),
    rodape: [["Total", String(linhas.reduce((s, l) => s + l.quantidade, 0))]],
    larguras: [3, 1],
    direita: [1],
  });
  pdf.ladoALado({ titulo: "Por categoria", tabela: resumo(porCategoria) }, { titulo: "Por causa", tabela: resumo(porCausa) });

  pdf.espaco(14);
  pdf.secao("Mortes registradas");
  const total = mortes.reduce((s, m) => s + m.quantidade, 0);
  pdf.tabela({
    cabecalho: ["Data", "Quantidade", "Categoria", "Valor", "Causa", "Área", "Responsável", "Tratada", "Observações"],
    linhas: mortes.map((m) => [
      dataBr(m.data),
      String(m.quantidade),
      m.categoria,
      m.valor != null ? reais(m.valor) : "-",
      m.causa,
      m.area,
      m.responsavel ?? "-",
      m.tratada == null ? "-" : m.tratada ? "Sim" : "Não",
      m.observacoes ?? "-",
    ]),
    rodape: [["Total", String(total), "", reais(mortes.reduce((s, m) => s + (m.valor ?? 0), 0)), "", "", "", "", ""]],
    larguras: [1, 0.8, 1.6, 1.1, 1.6, 1.3, 1.2, 0.7, 2.2],
    direita: [1, 3],
  });

  pdf.salvar(`Mortes - ${localNome}.pdf`);
}

// ---------------------------------------------------------------------------
// Diário (retrato): um bloco por dia, uma linha por evento.

export async function gerarPdfDiario(localNome: string, de: string, ate: string, filtro: string | null, eventos: EventoDiario[]) {
  const pdf = await RelatorioPdf.criar("retrato");
  pdf.titulo(
    `${localNome} - Diário da Fazenda`,
    [`De ${dataBr(de)} até ${dataBr(ate)}`, filtro].filter(Boolean).join(" - "),
  );

  if (eventos.length === 0) {
    pdf.texto("Nada registrado no período.");
  }

  const dias: { data: string; eventos: EventoDiario[] }[] = [];
  for (const e of eventos) {
    const ultimo = dias[dias.length - 1];
    if (ultimo && ultimo.data === e.data) ultimo.eventos.push(e);
    else dias.push({ data: e.data, eventos: [e] });
  }

  for (const dia of dias) {
    const d = new Date(dia.data + "T00:00:00");
    const extenso = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
    pdf.secao(extenso.charAt(0).toUpperCase() + extenso.slice(1), 10);
    pdf.tabela({
      cabecalho: ["Evento", "Animais", "Detalhe", "Área", "Responsável / valor"],
      linhas: dia.eventos.map((e) => [
        rotulosTipoDiario[e.tipo] ?? "Registro",
        e.total_animais > 0 ? String(e.total_animais) : "-",
        [e.detalhe, e.descricao ? `"${e.descricao}"` : null].filter(Boolean).join("\n") || "-",
        e.area_detalhe ?? "-",
        [e.responsavel, e.valor != null ? reais(e.valor) : null].filter(Boolean).join("\n") || "-",
      ]),
      larguras: [1.3, 0.7, 2.8, 1.8, 1.3],
      direita: [1],
    });
    pdf.espaco(8);
  }

  pdf.salvar(`Diário - ${localNome} - ${de} a ${ate}.pdf`);
}
