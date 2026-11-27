"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CampoValorReais } from "@/components/campo-valor-reais";
import { useMoeda } from "@/components/moeda";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { atualizarMorte, desfazerMorteDoAnimal } from "@/lib/actions/mortes";
import { CampoEnfermidade } from "./campo-enfermidade";
import type { GrupoMorte, OpcaoCategoriaMorte, OpcaoEnfermidade } from "./page";

const hojeISO = new Date().toISOString().slice(0, 10);

function identificacao(a: { nome: string | null; brinco: string | null; tatuagem: string | null }) {
  return [a.brinco, a.tatuagem, a.nome].filter(Boolean).join(" • ") || "Sem identificação";
}

type Props = {
  localId: string;
  grupo: GrupoMorte | null;
  enfermidades: OpcaoEnfermidade[];
  categorias: OpcaoCategoriaMorte[];
  onFechar: () => void;
};

type EdicaoAnimal = { categoriaId: string; valorBaixa: string };

// Edição de um registro de morte já feito — o registro novo é feito pela
// tela de três cards (NovaMorte).
export function DialogoMorte({ localId, grupo, enfermidades, categorias, onFechar }: Props) {
  const [resultado, acao, emAndamento] = useActionState(atualizarMorte, undefined);

  const [enfermidadesLocais, setEnfermidadesLocais] = useState(enfermidades);
  const [data, setData] = useState(grupo?.data ?? hojeISO);
  const [enfermidadeId, setEnfermidadeId] = useState(grupo?.enfermidade_id ?? "");
  const [tratada, setTratada] = useState(grupo?.tratada ?? false);
  const [responsavel, setResponsavel] = useState(grupo?.responsavel ?? "");
  const [descricao, setDescricao] = useState(grupo?.descricao ?? "");
  const [observacoes, setObservacoes] = useState(grupo?.observacoes ?? "");
  const { formatarOuTraco } = useMoeda();
  const [edicoes, setEdicoes] = useState<Record<string, EdicaoAnimal>>(() =>
    Object.fromEntries(
      (grupo?.animais ?? []).map((a) => [
        a.animal_id,
        { categoriaId: a.categoria_id, valorBaixa: a.valor_baixa != null ? String(a.valor_baixa) : "" },
      ]),
    ),
  );
  const [categoriaTodos, setCategoriaTodos] = useState("");
  const [valorTodos, setValorTodos] = useState("");

  // Categorias possíveis: mesma espécie dos animais e sexo compatível.
  const opcoesPara = (especie: string, sexo: string) =>
    categorias.filter((c) => c.especie === especie && (sexo === "desconhecido" || c.sexo === sexo || c.sexo === "desconhecido"));
  const opcoesTodos = useMemo(() => {
    const primeiro = grupo?.animais[0];
    if (!primeiro) return [];
    const sexos = new Set(grupo!.animais.map((a) => a.sexo));
    return categorias.filter(
      (c) => c.especie === primeiro.especie && (c.sexo === "desconhecido" || (sexos.size === 1 && (sexos.has(c.sexo) || sexos.has("desconhecido")))),
    );
  }, [grupo, categorias]);

  // Só vai para o servidor o que mudou.
  const alterados = (grupo?.animais ?? [])
    .filter((a) => {
      const e = edicoes[a.animal_id];
      const valorOriginal = a.valor_baixa != null ? String(a.valor_baixa) : "";
      return e && (e.categoriaId !== a.categoria_id || Number(e.valorBaixa || 0) !== Number(valorOriginal || 0));
    })
    .map((a) => ({ animalId: a.animal_id, ...edicoes[a.animal_id] }));

  const [apagando, setApagando] = useState<string | null>(null);

  async function apagarAnimal(animalId: string, nome: string) {
    if (!grupo) return;
    const ultimo = grupo.animais.length === 1;
    const pergunta = ultimo
      ? `Apagar este registro de morte? ${nome} volta ao rebanho ativo.`
      : `Tirar ${nome} deste registro de morte? Ele volta ao rebanho ativo.`;
    if (!confirm(pergunta)) return;
    setApagando(animalId);
    try {
      const r = await desfazerMorteDoAnimal(localId, grupo.ocorrencia_grupo_id, animalId);
      if (r.error) return alert(r.error);
      toast.success(ultimo ? "Registro de morte apagado." : `${nome} saiu do registro e voltou ao rebanho.`);
      onFechar();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Não foi possível apagar.");
    } finally {
      setApagando(null);
    }
  }

  function alterar(animalId: string, mudanca: Partial<EdicaoAnimal>) {
    setEdicoes((atual) => ({ ...atual, [animalId]: { ...atual[animalId], ...mudanca } }));
  }

  function aplicarATodos() {
    setEdicoes((atual) =>
      Object.fromEntries(
        Object.entries(atual).map(([id, e]) => [
          id,
          { categoriaId: categoriaTodos || e.categoriaId, valorBaixa: valorTodos !== "" ? valorTodos : e.valorBaixa },
        ]),
      ),
    );
  }

  useEffect(() => {
    if (resultado === undefined || resultado.erro) return;
    toast.success("Registro atualizado.");
    onFechar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultado]);

  return (
    <Dialog open={grupo !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar registro de morte</DialogTitle>
        </DialogHeader>
        {grupo && (
          <form action={acao} className="flex flex-col gap-4">
            <input type="hidden" name="localId" value={localId} />
            <input type="hidden" name="grupoId" value={grupo.ocorrencia_grupo_id} />
            <input type="hidden" name="animais" value={JSON.stringify(alterados)} />

            <div className="flex flex-col gap-2">
              <Label>Animais ({grupo.animais.length})</Label>
              {grupo.animais.length > 1 && (
                <div className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 p-2">
                  <div className="flex min-w-48 flex-1 flex-col gap-1">
                    <span className="text-xs text-muted-foreground">Categoria para todos</span>
                    <Select
                      value={categoriaTodos}
                      onValueChange={(v) => setCategoriaTodos((v as string) ?? "")}
                      items={opcoesTodos.map((c) => ({ value: c.id, label: c.descricao }))}
                    >
                      <SelectTrigger size="sm" className="w-full">
                        <SelectValue placeholder="Manter" />
                      </SelectTrigger>
                      <SelectContent>
                        {opcoesTodos.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.descricao}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex w-36 flex-col gap-1">
                    <span className="text-xs text-muted-foreground">Valor de baixa p/ todos</span>
                    <CampoValorReais value={valorTodos} onChange={setValorTodos} className="h-7" placeholder="Manter" />
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={aplicarATodos} disabled={!categoriaTodos && valorTodos === ""}>
                    Aplicar a todos
                  </Button>
                </div>
              )}
              <div className="max-h-64 overflow-y-auto rounded-md border">
                {grupo.animais.map((a) => {
                  const e = edicoes[a.animal_id] ?? { categoriaId: a.categoria_id, valorBaixa: "" };
                  const opcoes = opcoesPara(a.especie, a.sexo);
                  return (
                    <div key={a.animal_id} className="grid grid-cols-[minmax(0,1fr)_12rem_9rem_2rem] items-center gap-2 border-b px-2 py-1.5 last:border-b-0">
                      <span className="truncate text-sm">{identificacao(a)}</span>
                      <Select
                        value={e.categoriaId}
                        onValueChange={(v) => alterar(a.animal_id, { categoriaId: (v as string) || a.categoria_id })}
                        items={opcoes.map((c) => ({ value: c.id, label: c.descricao }))}
                      >
                        <SelectTrigger size="sm" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {opcoes.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.descricao}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <CampoValorReais
                        value={e.valorBaixa}
                        onChange={(v) => alterar(a.animal_id, { valorBaixa: v })}
                        className="h-7"
                        placeholder={a.valor_estoque != null ? formatarOuTraco(a.valor_estoque) : "Valor"}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive"
                        title="Apagar a morte deste animal"
                        disabled={apagando !== null}
                        onClick={() => apagarAnimal(a.animal_id, identificacao(a))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                Valor de baixa em branco: vale o valor de estoque do animal (mostrado no campo).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="dataMorte">Data</Label>
                <Input
                  id="dataMorte"
                  name="data"
                  type="date"
                  max={hojeISO}
                  required
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                />
              </div>
              <div className="flex items-end gap-2 pb-2">
                <Checkbox id="tratadaMorte" name="tratada" checked={tratada} onCheckedChange={(v) => setTratada(v === true)} />
                <Label htmlFor="tratadaMorte">Estava em tratamento</Label>
              </div>
            </div>

            <CampoEnfermidade
              htmlId="enfermidadeMorte"
              value={enfermidadeId}
              onValueChange={setEnfermidadeId}
              enfermidades={enfermidadesLocais}
              localId={localId}
              onCriada={(e) => setEnfermidadesLocais((atual) => [...atual, e])}
            />

            <div className="flex flex-col gap-2">
              <Label htmlFor="responsavelMorte">Responsável</Label>
              <Input
                id="responsavelMorte"
                name="responsavel"
                value={responsavel}
                onChange={(e) => setResponsavel(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="descricaoMorte">Descrição</Label>
              <Input
                id="descricaoMorte"
                name="descricao"
                placeholder="Ex.: Perda no piquete 3 após chuva forte"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="observacoesMorte">Observações</Label>
              <Textarea
                id="observacoesMorte"
                name="observacoes"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
              />
            </div>

            {resultado?.erro && <p className="text-sm text-destructive">{resultado.erro}</p>}
            <DialogFooter>
              <Button type="submit" disabled={emAndamento}>
                {emAndamento ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
