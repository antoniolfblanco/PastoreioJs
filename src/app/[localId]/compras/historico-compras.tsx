"use client";

import { Fragment, useMemo, useState } from "react";
import { useMoeda, SimboloMoeda } from "@/components/moeda";
import {
  Pencil,
  Trash2,
  ShoppingCart,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Calculator,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { CampoValorReais } from "@/components/campo-valor-reais";
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { apagarCompra, definirValorCompraAnimal, definirValorTotalCompra } from "@/lib/actions/compras";
import { DialogoEditarCompra } from "./dialogo-editar-compra";
import type { AnimalDaCompra, Compra } from "./page";

function formatarData(data: string | null) {
  return data ? new Date(data + "T00:00:00").toLocaleDateString("pt-BR") : "—";
}

type ColunaId = "data" | "descricao" | "fornecedor" | "quantidade" | "valor" | "pago";

const colunas: { id: ColunaId; rotulo: string; alinhamento?: "right" }[] = [
  { id: "data", rotulo: "Data" },
  { id: "descricao", rotulo: "Descrição" },
  { id: "fornecedor", rotulo: "Fornecedor" },
  { id: "quantidade", rotulo: "Quantidade", alinhamento: "right" },
  { id: "valor", rotulo: "Valor Total", alinhamento: "right" },
  { id: "pago", rotulo: "Pago" },
];

function valorOrdenacao(c: Compra, coluna: ColunaId): string | number {
  switch (coluna) {
    case "data":
      return c.data;
    case "descricao":
      return (c.descricao ?? "").toLowerCase();
    case "fornecedor":
      return (c.fornecedor ?? "").toLowerCase();
    case "quantidade":
      return c.animais.length;
    case "valor":
      return c.animais.reduce((s, a) => s + (a.valor_compra ?? 0), 0);
    case "pago":
      return c.pago ? 0 : 1;
  }
}

type Props = {
  localId: string;
  compras: Compra[];
  podeEditar: boolean;
};

export function HistoricoCompras({ localId, compras, podeEditar }: Props) {
  const formatarReais = useMoeda().formatarOuTraco;
  const [ordenacao, setOrdenacao] = useState<{ coluna: ColunaId; desc: boolean }>({ coluna: "data", desc: true });
  const [aberto, setAberto] = useState(false);
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<Compra | null>(null);
  const [definindoTotal, setDefinindoTotal] = useState<Compra | null>(null);
  const [definindoAnimal, setDefinindoAnimal] = useState<{ compraId: string; animalId: string; nome: string } | null>(
    null,
  );

  function ordenarPor(coluna: ColunaId) {
    setOrdenacao((atual) => (atual.coluna === coluna ? { coluna, desc: !atual.desc } : { coluna, desc: false }));
  }

  function alternarExpandida(id: string) {
    setExpandidas((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  const dados = useMemo(() => {
    return [...compras].sort((a, b) => {
      const va = valorOrdenacao(a, ordenacao.coluna);
      const vb = valorOrdenacao(b, ordenacao.coluna);
      const cmp =
        typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
      return ordenacao.desc ? -cmp : cmp;
    });
  }, [compras, ordenacao]);

  const totalAnimais = useMemo(() => dados.reduce((s, c) => s + c.animais.length, 0), [dados]);
  const totalValor = useMemo(
    () => dados.reduce((s, c) => s + c.animais.reduce((s2, a) => s2 + (a.valor_compra ?? 0), 0), 0),
    [dados],
  );

  async function excluir(compra: Compra) {
    if (
      !confirm(
        `Apagar a compra "${compra.descricao ?? formatarData(compra.data)}"? Isso apaga também os ${compra.animais.length} animal(is) criados por ela.`,
      )
    )
      return;
    try {
      const resultado = await apagarCompra(localId, compra.id);
      if (resultado.error) alert(resultado.error);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Não foi possível apagar.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={() => setAberto((atual) => !atual)} className="flex items-center gap-2 text-left">
        {aberto ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        <div>
          <h2 className="text-lg font-semibold">Histórico de compras ({compras.length})</h2>
          {!aberto && <p className="text-sm text-muted-foreground">Compras já registradas — clique pra expandir.</p>}
        </div>
      </button>

      {aberto &&
        (dados.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-12 text-muted-foreground">
            <ShoppingCart className="size-8" />
            <p>Nenhuma compra registrada ainda.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                {colunas.map((coluna) => (
                  <TableHead key={coluna.id} className={coluna.alinhamento === "right" ? "text-right" : undefined}>
                    <button
                      type="button"
                      onClick={() => ordenarPor(coluna.id)}
                      className={`inline-flex items-center gap-1 hover:text-foreground ${
                        coluna.alinhamento === "right" ? "flex-row-reverse" : ""
                      }`}
                    >
                      {coluna.rotulo}
                      {ordenacao.coluna === coluna.id ? (
                        ordenacao.desc ? (
                          <ArrowDown className="size-3.5" />
                        ) : (
                          <ArrowUp className="size-3.5" />
                        )
                      ) : (
                        <ArrowUpDown className="size-3.5 text-muted-foreground/50" />
                      )}
                    </button>
                  </TableHead>
                ))}
                {podeEditar && <TableHead className="w-28" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {dados.map((c) => {
                const expandida = expandidas.has(c.id);
                const valorTotalCompra = c.animais.reduce((s, a) => s + (a.valor_compra ?? 0), 0);
                return (
                  <Fragment key={c.id}>
                    <TableRow className="cursor-pointer" onClick={() => alternarExpandida(c.id)}>
                      <TableCell>
                        {expandida ? (
                          <ChevronDown className="size-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="size-4 text-muted-foreground" />
                        )}
                      </TableCell>
                      <TableCell className="font-medium">{formatarData(c.data)}</TableCell>
                      <TableCell>{c.descricao ?? "—"}</TableCell>
                      <TableCell>{c.fornecedor ?? "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.animais.length}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatarReais(valorTotalCompra)}</TableCell>
                      <TableCell>
                        <Badge variant={c.pago ? "secondary" : "outline"}>{c.pago ? "Pago" : "Pendente"}</Badge>
                      </TableCell>
                      {podeEditar && (
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="icon" className="size-7" title="Editar" onClick={() => setEditando(c)}>
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              title="Definir valor total (rateado)"
                              onClick={() => setDefinindoTotal(c)}
                            >
                              <Calculator className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-destructive"
                              title="Apagar"
                              onClick={() => excluir(c)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                    {expandida && (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell />
                        <TableCell colSpan={podeEditar ? 6 : 5}>
                          <ResumoCompra
                            compra={c}
                            podeEditar={podeEditar}
                            formatarReais={formatarReais}
                            onDefinirValor={(a) =>
                              setDefinindoAnimal({ compraId: c.id, animalId: a.id, nome: a.identificacao })
                            }
                          />
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell />
                <TableCell colSpan={3} className="text-sm font-normal text-muted-foreground">
                  {dados.length} {dados.length === 1 ? "compra" : "compras"}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">{totalAnimais}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatarReais(totalValor)}</TableCell>
                <TableCell />
                {podeEditar && <TableCell />}
              </TableRow>
            </TableFooter>
          </Table>
        ))}

      {podeEditar && (
        <DialogoEditarCompra localId={localId} compra={editando} onFechar={() => setEditando(null)} />
      )}

      <DialogoDefinirValorTotal
        localId={localId}
        compra={definindoTotal}
        onFechar={() => setDefinindoTotal(null)}
      />

      <DialogoDefinirValorAnimal
        localId={localId}
        alvo={definindoAnimal}
        onFechar={() => setDefinindoAnimal(null)}
      />
    </div>
  );
}

/** Mini-relatório da compra: uma linha por categoria (cabeças, peso médio,
 *  valor médio e total); clicar na categoria abre os animais dela. */
function ResumoCompra({
  compra,
  podeEditar,
  formatarReais,
  onDefinirValor,
}: {
  compra: Compra;
  podeEditar: boolean;
  formatarReais: (valor: number | null | undefined) => string;
  onDefinirValor: (animal: AnimalDaCompra) => void;
}) {
  const [abertas, setAbertas] = useState<Set<string>>(new Set());

  const grupos = useMemo(() => {
    const mapa = new Map<string, { descricao: string; ordem: number; animais: AnimalDaCompra[] }>();
    for (const a of compra.animais) {
      const g = mapa.get(a.categoria_descricao) ?? { descricao: a.categoria_descricao, ordem: a.categoria_ordem, animais: [] };
      g.animais.push(a);
      mapa.set(a.categoria_descricao, g);
    }
    return [...mapa.values()]
      .sort((a, b) => a.ordem - b.ordem || a.descricao.localeCompare(b.descricao, "pt-BR"))
      .map((g) => {
        const valor = g.animais.reduce((s, a) => s + (a.valor_compra ?? 0), 0);
        const comPeso = g.animais.filter((a) => a.peso_compra != null);
        const peso = comPeso.reduce((s, a) => s + (a.peso_compra ?? 0), 0);
        return {
          ...g,
          animais: [...g.animais].sort((a, b) => a.identificacao.localeCompare(b.identificacao, "pt-BR", { numeric: true })),
          valor,
          pesoMedio: comPeso.length ? peso / comPeso.length : null,
        };
      });
  }, [compra.animais]);

  const totalCabecas = compra.animais.length;
  const totalValor = grupos.reduce((s, g) => s + g.valor, 0);
  const comPeso = compra.animais.filter((a) => a.peso_compra != null);
  const pesoMedioTotal = comPeso.length ? comPeso.reduce((s, a) => s + (a.peso_compra ?? 0), 0) / comPeso.length : null;
  const kg = (p: number | null) => (p == null ? "—" : `${p.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`);

  function alternar(descricao: string) {
    setAbertas((atual) => {
      const novo = new Set(atual);
      if (novo.has(descricao)) novo.delete(descricao);
      else novo.add(descricao);
      return novo;
    });
  }

  if (totalCabecas === 0) return <p className="py-1 text-sm text-muted-foreground">Nenhum animal nesta compra.</p>;

  return (
    <div className="overflow-x-auto py-1">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="w-6" />
            <th className="py-1 text-left font-medium">Categoria</th>
            <th className="py-1 text-right font-medium">Cabeças</th>
            <th className="py-1 text-right font-medium">Peso médio</th>
            <th className="py-1 text-right font-medium">Valor médio</th>
            <th className="py-1 text-right font-medium">Valor total</th>
            {podeEditar && <th className="w-8" />}
          </tr>
        </thead>
        <tbody>
          {grupos.map((g) => {
            const aberta = abertas.has(g.descricao);
            return (
              <Fragment key={g.descricao}>
                <tr
                  className="cursor-pointer border-t hover:bg-muted/50"
                  onClick={(e) => {
                    e.stopPropagation();
                    alternar(g.descricao);
                  }}
                >
                  <td className="py-1">
                    {aberta ? (
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-3.5 text-muted-foreground" />
                    )}
                  </td>
                  <td className="py-1 font-medium">{g.descricao}</td>
                  <td className="py-1 text-right tabular-nums">{g.animais.length}</td>
                  <td className="py-1 text-right tabular-nums">{kg(g.pesoMedio)}</td>
                  <td className="py-1 text-right tabular-nums">{formatarReais(g.valor / g.animais.length)}</td>
                  <td className="py-1 text-right tabular-nums">{formatarReais(g.valor)}</td>
                  {podeEditar && <td />}
                </tr>
                {aberta &&
                  g.animais.map((a) => (
                    <tr key={a.id} className="text-muted-foreground">
                      <td />
                      <td className="py-0.5 pl-4" colSpan={2}>
                        {a.identificacao}
                      </td>
                      <td className="py-0.5 text-right tabular-nums">{kg(a.peso_compra)}</td>
                      <td />
                      <td className="py-0.5 text-right tabular-nums">{formatarReais(a.valor_compra)}</td>
                      {podeEditar && (
                        <td className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6"
                            title="Definir valor"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDefinirValor(a);
                            }}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
              </Fragment>
            );
          })}
        </tbody>
        {grupos.length > 1 && (
          <tfoot>
            <tr className="border-t font-medium">
              <td />
              <td className="py-1">Total</td>
              <td className="py-1 text-right tabular-nums">{totalCabecas}</td>
              <td className="py-1 text-right tabular-nums">{kg(pesoMedioTotal)}</td>
              <td className="py-1 text-right tabular-nums">{formatarReais(totalValor / totalCabecas)}</td>
              <td className="py-1 text-right tabular-nums">{formatarReais(totalValor)}</td>
              {podeEditar && <td />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function DialogoDefinirValorTotal({
  localId,
  compra,
  onFechar,
}: {
  localId: string;
  compra: Compra | null;
  onFechar: () => void;
}) {
  return (
    <Dialog open={compra !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Definir valor total da compra</DialogTitle>
        </DialogHeader>
        {/* Chave no conteúdo, nunca no DialogContent: remontar o Popup no
            meio da própria transição de fechamento fazia a janela "voltar"
            — reabrir sozinha assim que o usuário confirmava. */}
        {compra && <ConteudoDefinirValorTotal key={compra.id} localId={localId} compra={compra} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  );
}

function ConteudoDefinirValorTotal({
  localId,
  compra,
  onFechar,
}: {
  localId: string;
  compra: Compra;
  onFechar: () => void;
}) {
  const [valor, setValor] = useState("");
  const [emAndamento, setEmAndamento] = useState(false);
  const [erro, setErro] = useState<string | undefined>();

  async function confirmar() {
    const numero = Number(valor);
    if (!valor || Number.isNaN(numero) || numero < 0) {
      setErro("Informe um valor válido.");
      return;
    }
    setEmAndamento(true);
    setErro(undefined);
    try {
      const resultado = await definirValorTotalCompra(localId, compra.id, numero);
      if (resultado.error) {
        setErro(resultado.error);
        return;
      }
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setEmAndamento(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Rateia o valor entre os {compra.animais.length} animais desta compra — por peso quando todos tiverem peso
        registrado, senão igual por cabeça.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="valorTotalCompra">Valor total (<SimboloMoeda />)</Label>
        <CampoValorReais value={valor} onChange={setValor} />
      </div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      <DialogFooter>
        <Button type="button" disabled={emAndamento} onClick={confirmar}>
          {emAndamento ? "Salvando..." : "Ratear"}
        </Button>
      </DialogFooter>
    </div>
  );
}

function DialogoDefinirValorAnimal({
  localId,
  alvo,
  onFechar,
}: {
  localId: string;
  alvo: { compraId: string; animalId: string; nome: string } | null;
  onFechar: () => void;
}) {
  return (
    <Dialog open={alvo !== null} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Definir valor — {alvo?.nome}</DialogTitle>
        </DialogHeader>
        {alvo && <ConteudoDefinirValorAnimal key={alvo.animalId} localId={localId} alvo={alvo} onFechar={onFechar} />}
      </DialogContent>
    </Dialog>
  );
}

function ConteudoDefinirValorAnimal({
  localId,
  alvo,
  onFechar,
}: {
  localId: string;
  alvo: { compraId: string; animalId: string; nome: string };
  onFechar: () => void;
}) {
  const [valor, setValor] = useState("");
  const [emAndamento, setEmAndamento] = useState(false);
  const [erro, setErro] = useState<string | undefined>();

  async function confirmar() {
    const numero = Number(valor);
    if (!valor || Number.isNaN(numero) || numero < 0) {
      setErro("Informe um valor válido.");
      return;
    }
    setEmAndamento(true);
    setErro(undefined);
    try {
      const resultado = await definirValorCompraAnimal(localId, alvo.animalId, numero);
      if (resultado.error) {
        setErro(resultado.error);
        return;
      }
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setEmAndamento(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="valorAnimalCompra">Valor (<SimboloMoeda />)</Label>
        <CampoValorReais value={valor} onChange={setValor} />
      </div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      <DialogFooter>
        <Button type="button" disabled={emAndamento} onClick={confirmar}>
          {emAndamento ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </div>
  );
}
