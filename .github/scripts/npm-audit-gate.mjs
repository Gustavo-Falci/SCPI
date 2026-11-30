/**
 * Gate de `npm audit` com allowlist de advisories aceitas conscientemente.
 *
 * O `npm audit` não tem equivalente ao `--ignore-vuln` do pip-audit: ou o gate
 * bloqueia tudo de severidade high+, ou não bloqueia nada. Quando uma advisory
 * não tem correção possível (patch só existe em major incompatível, sem backport),
 * a única saída seria baixar o gate para `moderate`/`critical` — e aí advisory
 * high NOVA passaria batido. Este script mantém o bloqueio em high+ e abre
 * exceção só para IDs listados abaixo, com justificativa.
 *
 * Uso: npm audit --json | node ../.github/scripts/npm-audit-gate.mjs
 */

/**
 * Advisories de severidade high+ aceitas conscientemente.
 * Toda entrada precisa de motivo e de condição de saída (o que destrava a remoção).
 */
const ALLOWLIST = {
  "GHSA-w3rx-r6r6-pgpr": {
    pacote: "image-size",
    motivo:
      "DoS por laço infinito no parser ICNS. A correção só existe na major 2 " +
      "(2.0.3, publicada em 2026-09), sem backport para a 1.x. Na árvore entra " +
      "como image-size@1.2.1, pedido por metro@0.83.7 com `^1.0.2` (expo 55 → " +
      "@expo/metro) — override para a 2.x troca a API debaixo do metro. " +
      "Exposição real é de build/dev: metro é bundler, não vai no binário do app, " +
      "e só processa asset local do próprio repo — não há entrada de terceiro.",
    remover_quando:
      "o metro do SDK do Expo em uso passar a pedir image-size 2.0.3+ " +
      "(checar `npm ls image-size` em app/), ou sair backport 1.x corrigido.",
  },
  "GHSA-5p2g-fcmc-qvqq": {
    pacote: "image-size",
    motivo:
      "Mesmo pacote e mesma cadeia do GHSA-w3rx-r6r6-pgpr, outros parsers " +
      "(JXL e HEIF). Correção só na 2.x; vale a mesma justificativa.",
    remover_quando: "igual ao GHSA-w3rx-r6r6-pgpr.",
  },
  "GHSA-qr28-fpjm-wq7f": {
    pacote: "decode-uri-component",
    motivo:
      "DoS por tempo quadrático em URL malformada com muitos trechos " +
      "percent-encoded. A correção (0.5.1) é ESM puro (`type: module` desde a " +
      "0.4), e quem usa é query-string@7.1.3 (expo-router 55 e " +
      "@react-navigation/core 7), que faz `require` e chama o retorno como " +
      "função — override quebraria a navegação do app em runtime. Exposição: " +
      "roda no aparelho do próprio usuário (deep link / rota), não em servidor; " +
      "o pior caso é travar o próprio app de quem abre um link malicioso.",
    remover_quando:
      "expo-router/@react-navigation passarem a resolver query-string que " +
      "dependa de decode-uri-component 0.5.1+ (checar `npm ls " +
      "decode-uri-component` em app/), ou sair backport 0.2.x corrigido.",
  },
  "GHSA-mrhx-c7xc-m3w5": {
    pacote: "zod",
    motivo:
      "Esgotamento de memória ao validar array grande sem limite de tamanho. " +
      "Correção só no zod 4 (4.6.6), sem backport para a 3.x. Entra só como " +
      "zod@3.25.76 do @expo/cli (expo 55) — override para a 4 troca a API " +
      "debaixo do CLI. Nenhum código do app importa zod. Exposição: o CLI roda " +
      "na máquina de quem desenvolve e valida config do próprio repo, sem " +
      "entrada de terceiro; não vai no binário do app.",
    remover_quando:
      "o @expo/cli do SDK do Expo em uso passar a depender de zod 4.6.6+ " +
      "(checar `npm ls zod` em app/).",
  },
};

const BLOQUEIA = new Set(["high", "critical"]);

/** Extrai o ID GHSA-... da URL do advisory. */
function idDoAdvisory(url) {
  const match = /\/(GHSA-[\w-]+)$/.exec(url ?? "");
  return match ? match[1] : null;
}

async function lerStdin() {
  const partes = [];
  for await (const parte of process.stdin) partes.push(parte);
  return Buffer.concat(partes).toString("utf8");
}

const bruto = await lerStdin();

let relatorio;
try {
  relatorio = JSON.parse(bruto);
} catch {
  console.error("Não foi possível parsear a saída do `npm audit --json`.");
  console.error(bruto.slice(0, 2000));
  process.exit(1);
}

if (!relatorio.vulnerabilities) {
  console.error("Saída do `npm audit --json` sem o campo `vulnerabilities`.");
  process.exit(1);
}

// Uma advisory aparece em vários pacotes da cadeia (cada `via` objeto é a raiz
// real; strings são "depende de pacote vulnerável"). Dedupe pelo ID.
const encontradas = new Map();
for (const vuln of Object.values(relatorio.vulnerabilities)) {
  for (const via of vuln.via) {
    if (typeof via !== "object") continue;
    const id = idDoAdvisory(via.url);
    if (!id || encontradas.has(id)) continue;
    encontradas.set(id, {
      id,
      pacote: via.name,
      severidade: via.severity,
      titulo: via.title,
      url: via.url,
    });
  }
}

const bloqueantes = [...encontradas.values()].filter(
  (a) => BLOQUEIA.has(a.severidade) && !ALLOWLIST[a.id],
);

// Allowlist que não corresponde mais a nada na árvore vira lixo silencioso:
// avisa para a exceção não sobreviver ao problema que a justificava.
const obsoletas = Object.keys(ALLOWLIST).filter((id) => !encontradas.has(id));
for (const id of obsoletas) {
  console.log(
    `::notice::${id} (${ALLOWLIST[id].pacote}) está na allowlist mas não aparece ` +
      `mais no audit — remova a entrada de .github/scripts/npm-audit-gate.mjs.`,
  );
}

for (const id of Object.keys(ALLOWLIST)) {
  if (encontradas.has(id)) {
    console.log(`Ignorada (risco aceito): ${id} — ${ALLOWLIST[id].pacote}`);
  }
}

if (bloqueantes.length > 0) {
  console.error(`\n${bloqueantes.length} advisory high+ fora da allowlist:\n`);
  for (const a of bloqueantes) {
    console.error(`  [${a.severidade}] ${a.pacote} — ${a.titulo}`);
    console.error(`    ${a.url}`);
  }
  console.error(
    "\nCorrija a dependência ou, se o risco for aceito conscientemente, " +
      "adicione o ID à ALLOWLIST em .github/scripts/npm-audit-gate.mjs com motivo.",
  );
  process.exit(1);
}

const { high = 0, critical = 0 } = relatorio.metadata?.vulnerabilities ?? {};
console.log(
  `Nenhuma vulnerabilidade high+ fora da allowlist ` +
    `(${high} high / ${critical} critical no relatório, todas em cadeias já cobertas).`,
);
