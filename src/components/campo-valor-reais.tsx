"use client";

import { Input } from "@/components/ui/input";
import { useMoeda } from "@/components/moeda";
import { cn } from "@/lib/utils";

function paraCentavos(texto: string) {
  const digitos = texto.replace(/\D/g, "");
  return digitos ? parseInt(digitos, 10) : 0;
}

// Input mascarado de valor na moeda do local — só aceita dígitos, preenche da
// direita pra esquerda (tipo caixa eletrônico). O valor externo continua
// sendo uma string decimal simples ("1500.00"), igual todo campo de valor
// do resto do app.
export function CampoValorReais({
  value,
  onChange,
  disabled,
  className,
  placeholder,
}: {
  value: string;
  onChange: (valor: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const { formatar, simbolo } = useMoeda();
  const centavos = Math.round((Number(value.replace(",", ".")) || 0) * 100);
  const exibicao = value ? formatar(centavos / 100) : "";

  return (
    <Input
      inputMode="numeric"
      disabled={disabled}
      className={cn("text-right tabular-nums", className)}
      placeholder={placeholder ?? `${simbolo} 0`}
      value={exibicao}
      onChange={(e) => {
        const novosCentavos = paraCentavos(e.target.value);
        onChange(novosCentavos ? (novosCentavos / 100).toFixed(2) : "");
      }}
    />
  );
}
