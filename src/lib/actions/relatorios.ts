"use server";

import { criarClienteServidor } from "@/lib/supabase/server";

export type Especie = "bovino" | "ovino" | "equino";

// Uma linha do "Resumo de Movimentações": estoque inicial congelado na
// abertura do ciclo + entradas/saídas até a data escolhida. O estoque atual
// é calculado (inicial + entradas + acerto - saídas), não contado ao vivo,
// pra funcionar também com datas passadas — mesma conta do app.
export type LinhaMovimentacao = {
  categoria: string;
  grupo: string | null;
  estoqueInicial: number;
  compra: number;
  nascimento: number;
  entradaCategoria: number;
  venda: number;
  morte: number;
  saidaCategoria: number;
  consumo: number;
  furto: number;
  acertoContagem: number;
  transferenciaEntrada: number;
  transferenciaSaida: number;
  estoqueAtual: number;
  // Só quando o relatório pede valores. Inicial: abertura do ciclo (null se o
  // ciclo não tem valor por categoria guardado). Atual: rebanho de hoje, ou o
  // fechamento quando o ciclo já foi encerrado.
  inicial: ValorCategoria | null;
  atual: ValorCategoria | null;
  // Só quando o relatório pede resultados: o que saiu da categoria no período,
  // pelo valor de estoque, e o recebido nas vendas.
  resultado: ResultadoSaidas | null;
};

// Vendas: estoque e recebido só dos animais com preço (definitivo, ou o
// previsto quando ainda não há definitivo — vendaPrevistos conta esses);
// vendaSemPreco ficam fora do resultado. Mortes, consumo e furto saem pelo
// valor de estoque.
export type ResultadoSaidas = {
  vendaCabecas: number;
  vendaEstoque: number;
  vendaRecebido: number;
  vendaPrevistos: number;
  vendaSemPreco: number;
  morteCabecas: number;
  morteValor: number;
  consumoCabecas: number;
  consumoValor: number;
  furtoCabecas: number;
  furtoValor: number;
};

const RESULTADO_VAZIO: ResultadoSaidas = {
  vendaCabecas: 0,
  vendaEstoque: 0,
  vendaRecebido: 0,
  vendaPrevistos: 0,
  vendaSemPreco: 0,
  morteCabecas: 0,
  morteValor: 0,
  consumoCabecas: 0,
  consumoValor: 0,
  furtoCabecas: 0,
  furtoValor: 0,
};

// Valor somado e as cabeças da categoria; o unitário médio é o valor
// dividido pelas cabeças com valor. semValor = cabeças sem valor lançado.
export type ValorCategoria = { valor: number; cabecas: number; semValor: number };

// Reconciliação de valor do ciclo (RPC resumo_valores_ciclo), que fecha o
// relatório de cabeças com dinheiro.
export type ValoresCiclo = {
  valorInicial: number;
  entradasAdquiridas: number;
  nascimentos: number;
  reavaliacao: number;
  valorizacaoOrganica: number;
  saidas: number;
  valorFinal: number;
  saldo: number;
  vendasValorEstoque: number;
  vendasValorRecebido: number;
  vendasSemPreco: number;
  lucroVendas: number | null;
  lucroTransferencias: number;
  diferencaNaoExplicada: number;
};

export type ResumoEspecie = {
  especie: Especie;
  linhas: LinhaMovimentacao[];
  valores: ValoresCiclo | null;
};

function numero(v: unknown) {
  return v == null ? 0 : Number(v);
}

// Ordena pelos grupos cadastrados (na ordem do cadastro de grupos); quem não
// tem grupo vai para o fim. Dentro do grupo, mantém a ordem recebida.
function ordenarPorGrupo<T extends { grupo_id: string | null }>(itens: T[], ordemGrupo: Map<string, number>) {
  const posicao = (i: T) => (i.grupo_id && ordemGrupo.has(i.grupo_id) ? ordemGrupo.get(i.grupo_id)! : Infinity);
  return itens
    .map((item, indice) => ({ item, indice }))
    .sort((a, b) => posicao(a.item) - posicao(b.item) || a.indice - b.indice)
    .map((x) => x.item);
}

type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

const SEM_VALOR: ValorCategoria = { valor: 0, cabecas: 0, semValor: 0 };

function somarValor(mapa: Map<string, ValorCategoria>, categoriaId: string, valor: unknown) {
  const v = mapa.get(categoriaId) ?? { ...SEM_VALOR };
  v.valor += numero(valor);
  v.cabecas += 1;
  if (valor == null) v.semValor += 1;
  mapa.set(categoriaId, v);
}

// Valor por categoria guardado no ciclo (tabela ciclo_animal_valor): na
// abertura e, se o ciclo já foi encerrado, no fechamento. Mapa nulo quando o
// ciclo não tem nada guardado para aquele momento.
async function valoresCategoriaCiclo(
  supabase: Cliente,
  cicloId: string,
  especie: Especie,
): Promise<{ inicio: Map<string, ValorCategoria> | null; fim: Map<string, ValorCategoria> | null } | { error: string }> {
  const { data, error } = await supabase.rpc("valores_categoria_ciclo", { p_ciclo_id: cicloId, p_especie: especie });
  if (error) return { error: "Não foi possível carregar os valores do ciclo: " + error.message };
  let inicio: Map<string, ValorCategoria> | null = null;
  let fim: Map<string, ValorCategoria> | null = null;
  for (const r of (data ?? []) as Record<string, unknown>[]) {
    const v = { valor: numero(r.valor), cabecas: numero(r.cabecas), semValor: numero(r.sem_valor) };
    if (r.momento === "inicio") (inicio ??= new Map()).set(r.categoria_id as string, v);
    else (fim ??= new Map()).set(r.categoria_id as string, v);
  }
  return { inicio, fim };
}

// Valor de estoque atual (valor_atual, ou valor) somado por categoria, do
// rebanho próprio e ativo de hoje. Paginado: o PostgREST devolve no máximo
// 1000 linhas por chamada.
async function valoresPorCategoria(
  supabase: Cliente,
  localId: string,
  especies: Especie[],
  areaIds: string[] | null,
): Promise<{ valores: Map<string, ValorCategoria> } | { error: string }> {
  const valores = new Map<string, ValorCategoria>();
  const tamanho = 1000;
  for (let inicio = 0; ; inicio += tamanho) {
    let consulta = supabase
      .from("animal_rebanho")
      .select("id, categoria_id, valor, valor_atual")
      .eq("local_id", localId)
      .in("especie", especies);
    if (areaIds) consulta = consulta.in("area_id", areaIds);
    const { data, error } = await consulta.order("id").range(inicio, inicio + tamanho - 1);
    if (error) return { error: "Não foi possível carregar os valores: " + error.message };
    for (const a of data ?? []) somarValor(valores, a.categoria_id, a.valor_atual ?? a.valor);
    if ((data ?? []).length < tamanho) break;
  }
  return { valores };
}

type AnimalSaida = {
  id: string;
  categoria_id: string;
  valor: number | null;
  valor_venda_previsto?: number | null;
  valor_venda_definitivo?: number | null;
};

// Lê todas as páginas (o PostgREST devolve no máximo 1000 linhas).
async function todasPaginas<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[] | { error: string }> {
  const todos: T[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    const { data, error } = await consulta(inicio, inicio + 999);
    if (error) return { error: error.message };
    todos.push(...(data ?? []));
    if ((data ?? []).length < 1000) return todos;
  }
}

// Animais que saíram por um evento com data (venda, furto) no período.
async function animaisDosEventos(
  supabase: Cliente,
  tabela: "vendas" | "roubos_furtos",
  coluna: "venda_id" | "furto_id",
  localId: string,
  especie: Especie,
  de: string,
  ate: string,
): Promise<AnimalSaida[] | { error: string }> {
  const { data: eventos, error } = await supabase
    .from(tabela)
    .select("id")
    .eq("local_id", localId)
    .gte("data", de)
    .lte("data", ate);
  if (error) return { error: error.message };
  const ids = (eventos ?? []).map((e) => e.id as string);
  const animais: AnimalSaida[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const bloco = ids.slice(i, i + 100);
    const r = await todasPaginas<AnimalSaida>((d, a) =>
      supabase
        .from("animais")
        .select("id, categoria_id, valor, valor_venda_previsto, valor_venda_definitivo")
        .in(coluna, bloco)
        .eq("especie", especie)
        .order("id")
        .range(d, a),
    );
    if ("error" in r) return r;
    animais.push(...r);
  }
  return animais;
}

// Animais com ocorrência (morte, consumo) não desfeita no período.
async function animaisDasOcorrencias(
  supabase: Cliente,
  tabela: "ocorrencias_morte" | "ocorrencias_consumo",
  localId: string,
  especie: Especie,
  de: string,
  ate: string,
): Promise<AnimalSaida[] | { error: string }> {
  const r = await todasPaginas<{ animais: AnimalSaida | AnimalSaida[] | null }>((d, a) =>
    supabase
      .from(tabela)
      .select("id, animais!inner(id, categoria_id, valor)")
      .eq("local_id", localId)
      .eq("especie", especie)
      .eq("desfeita", false)
      .gte("data", de)
      .lte("data", ate)
      .order("id")
      .range(d, a),
  );
  if ("error" in r) return r;
  return r.flatMap((o) => (Array.isArray(o.animais) ? o.animais : o.animais ? [o.animais] : []));
}

// Resultado das saídas por categoria (a atual do animal, como na contagem de
// saídas). Valor de estoque: o da abertura do ciclo pra quem abriu o ciclo,
// o de entrada pra quem entrou nele — mesma base do resumo de valores.
async function resultadoSaidasPorCategoria(
  supabase: Cliente,
  localId: string,
  cicloId: string,
  especie: Especie,
  de: string,
  ate: string,
): Promise<{ resultados: Map<string, ResultadoSaidas> } | { error: string }> {
  const [vendidos, furtados, mortos, consumidos] = await Promise.all([
    animaisDosEventos(supabase, "vendas", "venda_id", localId, especie, de, ate),
    animaisDosEventos(supabase, "roubos_furtos", "furto_id", localId, especie, de, ate),
    animaisDasOcorrencias(supabase, "ocorrencias_morte", localId, especie, de, ate),
    animaisDasOcorrencias(supabase, "ocorrencias_consumo", localId, especie, de, ate),
  ]);
  for (const r of [vendidos, furtados, mortos, consumidos]) {
    if ("error" in r) return { error: "Não foi possível carregar as saídas: " + r.error };
  }
  const listas = [vendidos, furtados, mortos, consumidos] as AnimalSaida[][];

  const ids = [...new Set(listas.flat().map((a) => a.id))];
  const abertura = new Map<string, number | null>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from("ciclo_animal_valor")
      .select("animal_id, valor_inicial")
      .eq("ciclo_id", cicloId)
      .eq("no_inicio", true)
      .in("animal_id", ids.slice(i, i + 100));
    if (error) return { error: "Não foi possível carregar os valores do ciclo: " + error.message };
    for (const s of data ?? []) abertura.set(s.animal_id as string, s.valor_inicial == null ? null : Number(s.valor_inicial));
  }
  const estoque = (a: AnimalSaida) => numero(abertura.has(a.id) ? abertura.get(a.id) : a.valor);

  const resultados = new Map<string, ResultadoSaidas>();
  const de_ = (categoriaId: string) => {
    let r = resultados.get(categoriaId);
    if (!r) resultados.set(categoriaId, (r = { ...RESULTADO_VAZIO }));
    return r;
  };
  for (const a of vendidos as AnimalSaida[]) {
    const r = de_(a.categoria_id);
    r.vendaCabecas++;
    const recebido = a.valor_venda_definitivo ?? a.valor_venda_previsto;
    if (recebido == null) {
      r.vendaSemPreco++;
      continue;
    }
    if (a.valor_venda_definitivo == null) r.vendaPrevistos++;
    r.vendaRecebido += numero(recebido);
    r.vendaEstoque += estoque(a);
  }
  for (const a of mortos as AnimalSaida[]) {
    const r = de_(a.categoria_id);
    r.morteCabecas++;
    r.morteValor += estoque(a);
  }
  for (const a of consumidos as AnimalSaida[]) {
    const r = de_(a.categoria_id);
    r.consumoCabecas++;
    r.consumoValor += estoque(a);
  }
  for (const a of furtados as AnimalSaida[]) {
    const r = de_(a.categoria_id);
    r.furtoCabecas++;
    r.furtoValor += estoque(a);
  }
  return { resultados };
}

export async function buscarResumoMovimentacoes(
  localId: string,
  cicloId: string,
  dataFim: string,
  especies: Especie[],
  mostrarVazias: boolean,
  mostrarValores = false,
  mostrarResultados = false,
): Promise<{ especies: ResumoEspecie[]; cicloNome: string; cicloFim: string | null } | { error: string }> {
  if (especies.length === 0) return { error: "Escolha ao menos uma espécie." };
  const supabase = await criarClienteServidor();

  const { data: ciclo, error: erroCiclo } = await supabase
    .from("ciclos")
    .select("id, nome, data_inicio, data_fim, ativo")
    .eq("id", cicloId)
    .eq("local_id", localId)
    .maybeSingle();
  if (erroCiclo || !ciclo) return { error: "Ciclo não encontrado." };
  if (dataFim < ciclo.data_inicio) return { error: "A data do relatório é anterior ao início do ciclo." };

  const { data: inicial, error: erroInicial } = await supabase
    .from("estoque_ciclo_categoria")
    .select("categoria_id, estoque_inicial")
    .eq("ciclo_id", cicloId);
  if (erroInicial) return { error: "Não foi possível carregar o estoque inicial: " + erroInicial.message };
  const inicialPorCategoria = new Map((inicial ?? []).map((l) => [l.categoria_id as string, numero(l.estoque_inicial)]));

  const resultado: ResumoEspecie[] = [];
  for (const especie of especies) {
    let atuais: Map<string, ValorCategoria> | null = null;
    let iniciais: Map<string, ValorCategoria> | null = null;
    if (mostrarValores) {
      // Ciclo encerrado: o valor final é o do fechamento; ativo: o de hoje.
      const [a, g] = await Promise.all([
        ciclo.ativo ? valoresPorCategoria(supabase, localId, [especie], null) : null,
        valoresCategoriaCiclo(supabase, cicloId, especie),
      ]);
      if (a && "error" in a) return a;
      if ("error" in g) return g;
      atuais = a ? a.valores : (g.fim ?? new Map());
      iniciais = g.inicio ?? new Map();
    }
    let resultados: Map<string, ResultadoSaidas> | null = null;
    if (mostrarValores && mostrarResultados) {
      const r = await resultadoSaidasPorCategoria(supabase, localId, cicloId, especie, ciclo.data_inicio, dataFim);
      if ("error" in r) return r;
      resultados = r.resultados;
    }
    const [categorias, grupos, movimentos, valores] = await Promise.all([
      supabase
        .from("categorias")
        .select("id, descricao, grupo_id")
        .eq("local_id", localId)
        .eq("especie", especie)
        .eq("ativo", true)
        .order("ordem")
        .order("descricao"),
      supabase.from("grupos_categoria").select("id, nome, ordem").eq("local_id", localId).eq("especie", especie),
      supabase.rpc("resumo_movimentacoes_por_categoria_v2", {
        p_local_id: localId,
        p_especie: especie,
        p_data_inicio: ciclo.data_inicio,
        p_data_fim: dataFim,
      }),
      supabase.rpc("resumo_valores_ciclo", {
        p_local_id: localId,
        p_especie: especie,
        p_ciclo_id: cicloId,
        p_data_fim: dataFim,
      }),
    ]);
    const erro = categorias.error ?? grupos.error ?? movimentos.error ?? valores.error;
    if (erro) return { error: "Não foi possível gerar o relatório: " + erro.message };
    const nomeGrupo = new Map((grupos.data ?? []).map((g) => [g.id as string, g.nome as string]));
    const ordemGrupo = new Map((grupos.data ?? []).map((g) => [g.id as string, numero(g.ordem)]));

    const movPorCategoria = new Map(
      ((movimentos.data ?? []) as Record<string, unknown>[]).map((m) => [m.categoria_id as string, m]),
    );

    const linhas: LinhaMovimentacao[] = [];
    for (const c of ordenarPorGrupo(categorias.data ?? [], ordemGrupo)) {
      const m = movPorCategoria.get(c.id) ?? {};
      const l = {
        categoria: c.descricao as string,
        grupo: (c.grupo_id && nomeGrupo.get(c.grupo_id)) || null,
        estoqueInicial: inicialPorCategoria.get(c.id) ?? 0,
        compra: numero(m.compra),
        nascimento: numero(m.nascimento),
        entradaCategoria: numero(m.entrada_categoria),
        venda: numero(m.venda),
        morte: numero(m.morte),
        saidaCategoria: numero(m.saida_categoria),
        consumo: numero(m.consumo),
        furto: numero(m.furto),
        acertoContagem: numero(m.acerto_contagem),
        transferenciaEntrada: numero(m.transferencia_entrada),
        transferenciaSaida: numero(m.transferencia_saida),
      };
      const estoqueAtual =
        l.estoqueInicial +
        l.compra +
        l.nascimento +
        l.entradaCategoria +
        l.transferenciaEntrada +
        l.acertoContagem -
        (l.venda + l.morte + l.saidaCategoria + l.consumo + l.furto + l.transferenciaSaida);
      const temAlgo =
        l.estoqueInicial !== 0 ||
        l.compra !== 0 ||
        l.nascimento !== 0 ||
        l.entradaCategoria !== 0 ||
        l.venda !== 0 ||
        l.morte !== 0 ||
        l.saidaCategoria !== 0 ||
        l.consumo !== 0 ||
        l.furto !== 0 ||
        l.acertoContagem !== 0 ||
        l.transferenciaEntrada !== 0 ||
        l.transferenciaSaida !== 0;
      const inicial = iniciais ? (iniciais.get(c.id) ?? SEM_VALOR) : null;
      const atual = atuais ? (atuais.get(c.id) ?? SEM_VALOR) : null;
      const resultadoCategoria = resultados ? (resultados.get(c.id) ?? null) : null;
      if (mostrarVazias || temAlgo || (atual?.valor ?? 0) !== 0)
        linhas.push({ ...l, estoqueAtual, inicial, atual, resultado: resultadoCategoria });
    }

    const v = (valores.data ?? null) as Record<string, unknown> | null;
    resultado.push({
      especie,
      linhas,
      valores: v
        ? {
            valorInicial: numero(v.valor_inicial),
            entradasAdquiridas: numero(v.entradas_adquiridas),
            nascimentos: numero(v.nascimentos),
            reavaliacao: numero(v.reavaliacao),
            valorizacaoOrganica: numero(v.valorizacao_organica),
            saidas: numero(v.saidas),
            valorFinal: numero(v.valor_final),
            saldo: numero(v.saldo),
            vendasValorEstoque: numero(v.vendas_valor_estoque),
            vendasValorRecebido: numero(v.vendas_valor_recebido),
            vendasSemPreco: numero(v.vendas_sem_preco),
            lucroVendas: v.lucro_vendas == null ? null : numero(v.lucro_vendas),
            lucroTransferencias: numero(v.lucro_transferencias),
            diferencaNaoExplicada: numero(v.diferenca_nao_explicada),
          }
        : null,
    });
  }

  // cicloFim: data de fechamento quando o ciclo já foi encerrado (o valor
  // final por categoria é o do fechamento, não o de hoje).
  return {
    especies: resultado,
    cicloNome: ciclo.nome as string,
    cicloFim: ciclo.ativo ? null : ((ciclo.data_fim as string | null) ?? ciclo.data_inicio),
  };
}

export type LotacaoArea = {
  areaId: string;
  areaNome: string;
  grupo: string | null;
  itens: { categoria: string; grupo: string | null; total: number }[];
  total: number;
};

// Lotação atual (foto de agora) por área, nas espécies escolhidas. Categoria
// zerada some sempre; área zerada só aparece com mostrarVazias.
// Total por categoria somando as áreas escolhidas; `valor` só quando o
// relatório pede valores (valor de estoque atual: valor_atual ou valor).
export type TotalCategoriaLotacao = { categoria: string; grupo: string | null; total: number; valor: number | null };

export async function buscarLotacaoAreas(
  localId: string,
  especies: Especie[],
  areaIds: string[],
  mostrarVazias: boolean,
  mostrarValores = false,
): Promise<{ areas: LotacaoArea[]; totais: TotalCategoriaLotacao[] } | { error: string }> {
  if (especies.length === 0) return { error: "Escolha ao menos uma espécie." };
  if (areaIds.length === 0) return { error: "Selecione ao menos uma área." };
  const supabase = await criarClienteServidor();

  const [areas, gruposArea, gruposCategoria, contagem, categorias] = await Promise.all([
    supabase
      .from("areas")
      .select("id, nome, grupo_id")
      .eq("local_id", localId)
      .eq("ativo", true)
      .order("ordem")
      .order("nome"),
    supabase.from("grupos_area").select("id, nome, ordem").eq("local_id", localId),
    supabase.from("grupos_categoria").select("id, nome, ordem").eq("local_id", localId),
    supabase.rpc("contar_animais_por_area_e_categoria", { p_local_id: localId, p_especies: especies }),
    supabase
      .from("categorias")
      .select("id, descricao, grupo_id, especie, ordem")
      .eq("local_id", localId)
      .in("especie", especies)
      .eq("ativo", true)
      .order("ordem")
      .order("descricao"),
  ]);
  const erro = areas.error ?? gruposArea.error ?? gruposCategoria.error ?? contagem.error ?? categorias.error;
  if (erro) return { error: "Não foi possível gerar o relatório: " + erro.message };
  const nomeGrupoArea = new Map((gruposArea.data ?? []).map((g) => [g.id as string, g.nome as string]));
  const ordemGrupoArea = new Map((gruposArea.data ?? []).map((g) => [g.id as string, numero(g.ordem)]));
  const nomeGrupoCat = new Map((gruposCategoria.data ?? []).map((g) => [g.id as string, g.nome as string]));
  // Espécies diferentes têm grupos diferentes: ordena por espécie e depois
  // pela ordem do grupo dentro dela.
  const indiceEspecie = (e: string) => especies.indexOf(e as Especie);
  const ordemGrupoCat = new Map(
    (gruposCategoria.data ?? []).map((g) => [g.id as string, numero(g.ordem)]),
  );
  const categoriasOrdenadas = [...(categorias.data ?? [])]
    .map((c, indice) => ({ c, indice }))
    .sort((a, b) => {
      const pos = (c: (typeof a)["c"]) => (c.grupo_id && ordemGrupoCat.has(c.grupo_id) ? ordemGrupoCat.get(c.grupo_id)! : Infinity);
      return indiceEspecie(a.c.especie) - indiceEspecie(b.c.especie) || pos(a.c) - pos(b.c) || a.indice - b.indice;
    })
    .map((x) => x.c);

  const porArea = new Map<string, Map<string, number>>();
  for (const l of (contagem.data ?? []) as { area_id: string; categoria_id: string; total: number }[]) {
    if (!porArea.has(l.area_id)) porArea.set(l.area_id, new Map());
    porArea.get(l.area_id)!.set(l.categoria_id, numero(l.total));
  }

  const ids = new Set(areaIds);
  const resultado: LotacaoArea[] = [];
  for (const a of ordenarPorGrupo(areas.data ?? [], ordemGrupoArea)) {
    if (!ids.has(a.id)) continue;
    const contas = porArea.get(a.id) ?? new Map<string, number>();
    // Na ordem das categorias (ordem + descrição), só as com animal.
    const itens = categoriasOrdenadas
      .filter((c) => (contas.get(c.id) ?? 0) > 0)
      .map((c) => ({
        categoria: c.descricao as string,
        grupo: (c.grupo_id && nomeGrupoCat.get(c.grupo_id)) || null,
        total: contas.get(c.id)!,
      }));
    const total = itens.reduce((s, i) => s + i.total, 0);
    if (mostrarVazias || total > 0)
      resultado.push({
        areaId: a.id,
        areaNome: a.nome,
        grupo: (a.grupo_id && nomeGrupoArea.get(a.grupo_id)) || null,
        itens,
        total,
      });
  }

  // Totais por categoria nas áreas escolhidas.
  const qtdPorCategoria = new Map<string, number>();
  for (const areaId of ids) {
    for (const [categoriaId, n] of porArea.get(areaId) ?? []) {
      qtdPorCategoria.set(categoriaId, (qtdPorCategoria.get(categoriaId) ?? 0) + n);
    }
  }

  let valorPorCategoria: Map<string, ValorCategoria> | null = null;
  if (mostrarValores) {
    const v = await valoresPorCategoria(supabase, localId, especies, areaIds);
    if ("error" in v) return v;
    valorPorCategoria = v.valores;
  }

  const totais: TotalCategoriaLotacao[] = categoriasOrdenadas
    .filter((c) => (qtdPorCategoria.get(c.id) ?? 0) > 0)
    .map((c) => ({
      categoria: c.descricao as string,
      grupo: (c.grupo_id && nomeGrupoCat.get(c.grupo_id)) || null,
      total: qtdPorCategoria.get(c.id)!,
      valor: valorPorCategoria ? (valorPorCategoria.get(c.id)?.valor ?? 0) : null,
    }));

  return { areas: resultado, totais };
}

// ---------------------------------------------------------------------------
// Relatório de Vendas: uma linha por venda e categoria, no período.

export type LinhaVendaRelatorio = {
  vendaId: string;
  data: string;
  descricao: string | null;
  comprador: string | null;
  especie: Especie;
  categoria: string;
  ordemCategoria: number;
  cabecas: number;
  // Peso somado e as cabeças que têm peso (a média é só entre elas).
  peso: number;
  cabecasComPeso: number;
  valor: number;
  // Cabeças ainda sem valor definitivo (a rendimento): entram pelo previsto.
  previstos: number;
  semValor: number;
};

export async function buscarRelatorioVendas(
  localId: string,
  de: string,
  ate: string,
  especies: Especie[],
): Promise<{ linhas: LinhaVendaRelatorio[] } | { error: string }> {
  if (especies.length === 0) return { error: "Escolha ao menos uma espécie." };
  if (!de || !ate || de > ate) return { error: "Período inválido." };
  const supabase = await criarClienteServidor();

  const { data: vendas, error: erroVendas } = await supabase
    .from("vendas")
    .select("id, data, descricao, comprador")
    .eq("local_id", localId)
    .gte("data", de)
    .lte("data", ate);
  if (erroVendas) return { error: "Não foi possível carregar as vendas: " + erroVendas.message };
  const vendaPorId = new Map((vendas ?? []).map((v) => [v.id as string, v]));
  const ids = [...vendaPorId.keys()];

  const linhas = new Map<string, LinhaVendaRelatorio>();
  // Em blocos de vendas (URL) e paginado (limite de 1000 linhas do PostgREST).
  for (let i = 0; i < ids.length; i += 100) {
    const bloco = ids.slice(i, i + 100);
    for (let inicio = 0; ; inicio += 1000) {
      const { data, error } = await supabase
        .from("animais")
        .select(
          "id, venda_id, especie, peso_venda, valor_venda_previsto, valor_venda_definitivo, categorias!categoria_id(descricao, ordem)",
        )
        .in("venda_id", bloco)
        .in("especie", especies)
        .order("id")
        .range(inicio, inicio + 999);
      if (error) return { error: "Não foi possível carregar os animais vendidos: " + error.message };
      for (const a of data ?? []) {
        const venda = vendaPorId.get(a.venda_id as string)!;
        const cat = (Array.isArray(a.categorias) ? a.categorias[0] : a.categorias) as
          | { descricao: string; ordem: number | null }
          | null;
        const categoria = cat?.descricao ?? "Sem categoria";
        const chave = `${a.venda_id}|${a.especie}|${categoria}`;
        const l = linhas.get(chave) ?? {
          vendaId: venda.id as string,
          data: venda.data as string,
          descricao: venda.descricao as string | null,
          comprador: venda.comprador as string | null,
          especie: a.especie as Especie,
          categoria,
          ordemCategoria: cat?.ordem ?? 9999,
          cabecas: 0,
          peso: 0,
          cabecasComPeso: 0,
          valor: 0,
          previstos: 0,
          semValor: 0,
        };
        l.cabecas++;
        if (a.peso_venda != null) {
          l.peso += numero(a.peso_venda);
          l.cabecasComPeso++;
        }
        const valor = a.valor_venda_definitivo ?? a.valor_venda_previsto;
        if (valor == null) l.semValor++;
        else if (a.valor_venda_definitivo == null) l.previstos++;
        l.valor += numero(valor);
        linhas.set(chave, l);
      }
      if ((data ?? []).length < 1000) break;
    }
  }

  return { linhas: [...linhas.values()] };
}
