"use client";

import { useMemo, useState } from "react";
import { useMoeda, SimboloMoeda } from "@/components/moeda";
import { toast } from "sonner";
import { Plus, X, ArrowRight, Calculator } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { TabelaResumo, contar } from "@/components/tabela-resumo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CampoValorReais } from "@/components/campo-valor-reais";
import { cn } from "@/lib/utils";
import { ratearValorTotal, rateioPorPeso } from "@/lib/rateio";
import { registrarCompra } from "@/lib/actions/compras";
import { CampoArea } from "../animais/campo-area";
import { CampoCategoria } from "../animais/campo-categoria";
import { CampoRaca } from "../animais/campo-raca";
import type { CategoriaIvz, Especie, OpcaoArea, OpcaoCategoria, OpcaoRaca, Sexo } from "./page";

const rotulosEspecie: Record<Especie, string> = { bovino: "Bovino", ovino: "Ovino", equino: "Equino" };
const grausSangue = ["PO", "PC", "1/4", "1/2", "SR", "Desconhecido"];

function exigeRegistro(grauSangue: string) {
  return grauSangue !== "SR" && grauSangue !== "Desconhecido";
}

const hojeISO = new Date().toISOString().slice(0, 10);

type ItemCompra = {
  id: string;
  quantidade: number;
  especie: Especie;
  areaId: string;
  areaNome: string;
  categoriaId: string;
  categoriaDescricao: string;
  categoriaSexo: Sexo;
  nome: string | null;
  brinco: string | null;
  tatuagem: string | null;
  dataNascimento: string | null;
  racaId: string;
  racaDescricao: string;
  grauSangue: string;
  registroProvisorio: string | null;
  registroDefinitivo: string | null;
  castrado: boolean;
  peso: number | null;
  valor: number | null;
};

function tituloItem(item: ItemCompra) {
  if (item.quantidade > 1) return `${item.quantidade} × ${item.categoriaDescricao}`;
  const ids = [item.nome, item.brinco, item.tatuagem].filter(Boolean);
  return ids.length > 0 ? ids.join(" • ") : item.categoriaDescricao;
}

type Props = {
  localId: string;
  areas: OpcaoArea[];
  categorias: OpcaoCategoria[];
  racas: OpcaoRaca[];
  categoriasIvz: CategoriaIvz[];
  podeEditar: boolean;
};

export function FormularioCompra({ localId, areas, categorias, racas, categoriasIvz, podeEditar }: Props) {
  const formatarReais = useMoeda().formatar;
  const [aberta, setAberta] = useState(false);
  const [emAndamento, setEmAndamento] = useState(false);
  const [erro, setErro] = useState<string | undefined>();

  const [descricao, setDescricao] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [data, setData] = useState(hojeISO);
  const [prazoPagamento, setPrazoPagamento] = useState("");
  const [pago, setPago] = useState(false);
  const [responsavel, setResponsavel] = useState("");
  const [observacoes, setObservacoes] = useState("");

  const [areasLocais, setAreasLocais] = useState(areas);
  const [categoriasLocais, setCategoriasLocais] = useState(categorias);
  const [racasLocais, setRacasLocais] = useState(racas);

  const [especie, setEspecie] = useState<Especie>("bovino");
  const [areaId, setAreaId] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [racaId, setRacaId] = useState(racas.find((r) => r.padrao)?.id ?? "");
  const [grauSangue, setGrauSangue] = useState("Desconhecido");
  const [registroProvisorio, setRegistroProvisorio] = useState("");
  const [registroDefinitivo, setRegistroDefinitivo] = useState("");
  const [precificarPorPeso, setPrecificarPorPeso] = useState(false);
  const [valorKg, setValorKg] = useState("");
  const [valorUnitario, setValorUnitario] = useState("");

  const [quantidade, setQuantidade] = useState("1");
  const [nome, setNome] = useState("");
  const [brinco, setBrinco] = useState("");
  const [tatuagem, setTatuagem] = useState("");
  const [dataNascimento, setDataNascimento] = useState("");
  const [peso, setPeso] = useState("");
  const [castrado, setCastrado] = useState(false);
  const [erroItem, setErroItem] = useState<string | undefined>();

  const [itens, setItens] = useState<ItemCompra[]>([]);
  const [valorTotalRatear, setValorTotalRatear] = useState("");

  const categoriasDaEspecie = useMemo(
    () => categoriasLocais.filter((c) => c.especie === especie),
    [categoriasLocais, especie],
  );
  const categoriaSelecionada = categoriasLocais.find((c) => c.id === categoriaId);

  function valorCalculado(pesoAtual: number | null): number | null {
    if (precificarPorPeso) {
      const kg = Number(valorKg);
      if (pesoAtual != null && valorKg && !Number.isNaN(kg)) return pesoAtual * kg;
      return null;
    }
    const unitario = Number(valorUnitario);
    return valorUnitario && !Number.isNaN(unitario) ? unitario : null;
  }

  const previaValor = valorCalculado(peso ? Number(peso) : null);

  function adicionarItem() {
    const qtd = Number(quantidade);
    const area = areasLocais.find((a) => a.id === areaId);
    const categoria = categoriasDaEspecie.find((c) => c.id === categoriaId);
    const raca = racasLocais.find((r) => r.id === racaId);

    if (!Number.isInteger(qtd) || qtd < 1) return setErroItem("Informe uma quantidade válida.");
    if (!area) return setErroItem("Selecione a área.");
    if (!categoria) return setErroItem("Selecione a categoria.");
    if (!raca) return setErroItem("Selecione a raça.");

    const pesoNumero = peso ? Number(peso) : null;
    setErroItem(undefined);
    setItens((atual) => [
      ...atual,
      {
        id: crypto.randomUUID(),
        quantidade: qtd,
        especie,
        areaId: area.id,
        areaNome: area.nome,
        categoriaId: categoria.id,
        categoriaDescricao: categoria.descricao,
        categoriaSexo: categoria.sexo,
        nome: qtd === 1 ? nome.trim() || null : null,
        brinco: qtd === 1 ? brinco.trim().toUpperCase() || null : null,
        tatuagem: qtd === 1 ? tatuagem.trim() || null : null,
        dataNascimento: dataNascimento || null,
        racaId: raca.id,
        racaDescricao: raca.descricao,
        grauSangue,
        registroProvisorio: exigeRegistro(grauSangue) ? registroProvisorio.trim() || null : null,
        registroDefinitivo: exigeRegistro(grauSangue) ? registroDefinitivo.trim() || null : null,
        castrado: categoria.sexo === "macho" ? castrado : false,
        peso: pesoNumero,
        valor: valorCalculado(pesoNumero),
      },
    ]);
    setQuantidade("1");
    setNome("");
    setBrinco("");
    setTatuagem("");
    setDataNascimento("");
    setPeso("");
    setCastrado(false);
  }

  function removerItem(id: string) {
    setItens((atual) => atual.filter((i) => i.id !== id));
  }

  const itensParaRateio = useMemo(() => itens.map((i) => ({ quantidade: i.quantidade, peso: i.peso })), [itens]);
  const podeRatearPorPeso = rateioPorPeso(itensParaRateio);

  function ratearTotal() {
    const total = Number(valorTotalRatear);
    if (!valorTotalRatear || Number.isNaN(total)) return;
    const valores = ratearValorTotal(total, itensParaRateio);
    setItens((atual) => atual.map((item, indice) => ({ ...item, valor: valores[indice] ?? item.valor })));
  }

  const totalAnimais = itens.reduce((s, i) => s + i.quantidade, 0);
  const totalValor = itens.reduce((s, i) => s + (i.valor ?? 0) * i.quantidade, 0);

  async function concluirCompra() {
    setEmAndamento(true);
    setErro(undefined);

    const formData = new FormData();
    formData.set("localId", localId);
    formData.set("descricao", descricao);
    formData.set("fornecedor", fornecedor);
    formData.set("data", data);
    formData.set("prazoPagamento", prazoPagamento);
    if (pago) formData.set("pago", "on");
    formData.set("responsavel", responsavel);
    formData.set("observacoes", observacoes);
    formData.set(
      "animais",
      JSON.stringify(
        itens.flatMap((item) =>
          Array.from({ length: item.quantidade }, () => ({
            area_id: item.areaId,
            categoria_id: item.categoriaId,
            especie: item.especie,
            nome: item.nome,
            brinco: item.brinco,
            tatuagem: item.tatuagem,
            data_nascimento: item.dataNascimento,
            raca_id: item.racaId,
            sexo: item.categoriaSexo,
            grau_sangue: item.grauSangue,
            registro_provisorio: item.registroProvisorio,
            registro_definitivo: item.registroDefinitivo,
            castrado: item.castrado,
            peso_compra: item.peso,
            valor_compra: item.valor,
          })),
        ),
      ),
    );

    const resultado = await registrarCompra(undefined, formData);
    setEmAndamento(false);
    if (resultado?.erro) {
      setErro(resultado.erro);
      return;
    }
    toast.success("Compra registrada com sucesso!");
    setDescricao("");
    setFornecedor("");
    setData(hojeISO);
    setPrazoPagamento("");
    setPago(false);
    setResponsavel("");
    setObservacoes("");
    setItens([]);
    setValorTotalRatear("");
    setAberta(false);
  }

  function cancelar() {
    if (itens.length > 0 && !confirm("Descartar os animais da lista?")) return;
    setItens([]);
    setValorTotalRatear("");
    setErro(undefined);
    setErroItem(undefined);
    setAberta(false);
  }

  if (!podeEditar) return null;

  if (!aberta) {
    return (
      <div>
        <Button onClick={() => setAberta(true)}>
          <Plus className="size-4" />
          Nova compra
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Registrar compra</h2>
        <div className="flex flex-wrap items-center gap-1">
          {Object.entries(rotulosEspecie).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setEspecie(value as Especie);
                setCategoriaId("");
              }}
              className={cn(buttonVariants({ variant: especie === value ? "secondary" : "ghost", size: "sm" }))}
            >
              {label}
            </button>
          ))}
          <Button variant="ghost" size="sm" onClick={cancelar}>
            <X className="size-4" />
            Cancelar
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem_minmax(0,1fr)]">
        {/* Card 1: dados da compra */}
        <Card className="min-w-0 self-start">
          <CardHeader>
            <CardTitle>Compra</CardTitle>
            <CardDescription>Dados gerais — valem pra todos os animais.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="descricaoCompraNova">Descrição</Label>
              <Input
                id="descricaoCompraNova"
                placeholder="Ex.: reposição de recria, lote de invernada..."
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fornecedorCompraNova">Fornecedor</Label>
              <Input id="fornecedorCompraNova" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="dataCompraNova">Data da compra</Label>
                <Input
                  id="dataCompraNova"
                  type="date"
                  max={hojeISO}
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="prazoPagamentoCompraNova">Prazo de pagamento</Label>
                <Input
                  id="prazoPagamentoCompraNova"
                  type="date"
                  value={prazoPagamento}
                  onChange={(e) => setPrazoPagamento(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="pagoCompraNova" checked={pago} onCheckedChange={(v) => setPago(v === true)} />
              <Label htmlFor="pagoCompraNova">Pago</Label>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="responsavelCompraNova">Responsável</Label>
              <Input id="responsavelCompraNova" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="observacoesCompraNova">Observações</Label>
              <Textarea
                id="observacoesCompraNova"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                className="min-h-16"
              />
            </div>
          </CardContent>
        </Card>

        {/* Meio: dados dos animais */}
        <div className="flex flex-col gap-3 self-start rounded-xl border bg-muted/30 p-4">
          <h3 className="font-medium">Animais — {rotulosEspecie[especie]}</h3>
          <CampoArea
            htmlId="areaCompraItem"
            value={areaId}
            onValueChange={setAreaId}
            areas={areasLocais}
            localId={localId}
            onCriada={(a) => setAreasLocais((atual) => [...atual, a])}
          />
          <CampoCategoria
            htmlId="categoriaCompraItem"
            value={categoriaId}
            onValueChange={setCategoriaId}
            categorias={categoriasDaEspecie}
            categoriasIvz={categoriasIvz}
            especie={especie}
            localId={localId}
            onCriada={(c) => setCategoriasLocais((atual) => [...atual, c])}
          />
          <CampoRaca
            htmlId="racaCompraItem"
            value={racaId}
            onValueChange={setRacaId}
            racas={racasLocais}
            localId={localId}
            onCriada={(r) => setRacasLocais((atual) => [...atual, r])}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grauSangueCompraItem">Grau de sangue</Label>
            <Select
              value={grauSangue}
              onValueChange={(v) => setGrauSangue(v ?? "Desconhecido")}
              items={grausSangue.map((g) => ({ value: g, label: g }))}
            >
              <SelectTrigger id="grauSangueCompraItem" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {grausSangue.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {exigeRegistro(grauSangue) && (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="registroProvisorioCompraItem">Reg. provisório</Label>
                <Input
                  id="registroProvisorioCompraItem"
                  value={registroProvisorio}
                  onChange={(e) => setRegistroProvisorio(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="registroDefinitivoCompraItem">Reg. definitivo</Label>
                <Input
                  id="registroDefinitivoCompraItem"
                  value={registroDefinitivo}
                  onChange={(e) => setRegistroDefinitivo(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="quantidadeCompraItem">Quantidade</Label>
              <Input
                id="quantidadeCompraItem"
                type="number"
                min={1}
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pesoCompraItem">Peso (kg)</Label>
              <Input id="pesoCompraItem" type="number" step="0.1" value={peso} onChange={(e) => setPeso(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dataNascimentoCompraItem">Data de nascimento</Label>
            <Input
              id="dataNascimentoCompraItem"
              type="date"
              max={hojeISO}
              value={dataNascimento}
              onChange={(e) => setDataNascimento(e.target.value)}
            />
          </div>

          {quantidade === "1" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="brincoCompraItem">Brinco</Label>
                  <Input id="brincoCompraItem" value={brinco} onChange={(e) => setBrinco(e.target.value.toUpperCase())} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="tatuagemCompraItem">Tatuagem</Label>
                  <Input id="tatuagemCompraItem" value={tatuagem} onChange={(e) => setTatuagem(e.target.value)} />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nomeCompraItem">Nome</Label>
                <Input id="nomeCompraItem" value={nome} onChange={(e) => setNome(e.target.value)} />
              </div>
            </>
          )}

          {categoriaSelecionada?.sexo === "macho" && (
            <div className="flex items-center gap-2">
              <Checkbox id="castradoCompraItem" checked={castrado} onCheckedChange={(v) => setCastrado(v === true)} />
              <Label htmlFor="castradoCompraItem">Castrado</Label>
            </div>
          )}

          <div className="flex flex-col gap-2 border-t pt-3">
            <div className="flex items-center gap-2">
              <Checkbox
                id="precificarPorPesoCompra"
                checked={precificarPorPeso}
                onCheckedChange={(v) => setPrecificarPorPeso(v === true)}
              />
              <Label htmlFor="precificarPorPesoCompra">Precificar por peso (<SimboloMoeda />/kg)</Label>
            </div>
            {precificarPorPeso ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="valorKgCompraItem">Valor por kg (<SimboloMoeda />)</Label>
                <Input
                  id="valorKgCompraItem"
                  type="number"
                  step="0.01"
                  value={valorKg}
                  onChange={(e) => setValorKg(e.target.value)}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="valorUnitarioCompraItem">Valor por cabeça (<SimboloMoeda />)</Label>
                <Input
                  id="valorUnitarioCompraItem"
                  type="number"
                  step="0.01"
                  value={valorUnitario}
                  onChange={(e) => setValorUnitario(e.target.value)}
                />
              </div>
            )}
            {previaValor != null && (
              <p className="text-sm text-muted-foreground">
                Valor: {formatarReais(previaValor)}
                {Number(quantidade) > 1 && ` × ${quantidade} = ${formatarReais(previaValor * Number(quantidade))}`}
              </p>
            )}
          </div>

          {erroItem && <p className="text-sm text-destructive">{erroItem}</p>}

          <Button type="button" onClick={adicionarItem}>
            Adicionar {Number(quantidade) > 1 ? `(${quantidade})` : ""}
            <ArrowRight className="size-4" />
          </Button>
        </div>

        {/* Card 3: lista */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Animais desta compra</CardTitle>
            <CardDescription>
              {totalAnimais} animal(is) em {itens.length} lançamento(s) · {formatarReais(totalValor)}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {itens.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                <p>Preencha os dados dos animais e clique em Adicionar.</p>
              </div>
            ) : (
              <>
                <div className="flex max-h-[32rem] flex-col gap-2 overflow-auto">
                  {itens.map((item) => (
                    <div key={item.id} className="flex gap-2 rounded-lg border p-3">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                        <span className="font-medium">{tituloItem(item)}</span>
                        <span className="text-muted-foreground">
                          {item.categoriaDescricao} · {item.areaNome}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {[
                            item.racaDescricao,
                            item.grauSangue,
                            item.peso != null ? `${item.peso} kg` : null,
                            item.castrado ? "castrado" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      <div className="flex shrink-0 flex-col items-end text-sm tabular-nums">
                        <span>{item.valor != null ? formatarReais(item.valor * item.quantidade) : "—"}</span>
                        {item.quantidade > 1 && item.valor != null && (
                          <span className="text-xs text-muted-foreground">{formatarReais(item.valor)}/cab.</span>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-destructive"
                        title="Tirar da lista"
                        onClick={() => removerItem(item.id)}
                      >
                        <X className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>

                <TabelaResumo
                  titulo="Por categoria"
                  linhas={contar(itens.flatMap((i) => Array<string>(i.quantidade).fill(i.categoriaDescricao)))}
                />

                <div className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 p-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="valorTotalRatearCompra">
                      Definir valor total {podeRatearPorPeso ? "(rateado por peso)" : "(dividido igual por cabeça)"}
                    </Label>
                    <CampoValorReais value={valorTotalRatear} onChange={setValorTotalRatear} className="w-40" />
                  </div>
                  <Button type="button" variant="outline" onClick={ratearTotal}>
                    <Calculator className="size-4" />
                    Ratear
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {erro && <p className="text-sm text-destructive">{erro}</p>}

      <Button
        size="lg"
        className="h-12 text-base"
        disabled={emAndamento || itens.length === 0}
        onClick={concluirCompra}
      >
        {emAndamento ? "Registrando..." : `Finalizar compra (${totalAnimais} animais · ${formatarReais(totalValor)})`}
      </Button>
    </div>
  );
}
