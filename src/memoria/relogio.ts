// Relógio único da camada de sessão. Com FIXED_NOW definido (ex.: na comparação gravada), datas e
// protocolos ficam determinísticos: os prompts gerados são idênticos entre execuções, o que permite
// reproduzir as respostas gravadas em fixtures (ver src/llm/cache.ts).
const FIXED_NOW = process.env.FIXED_NOW;

let sequencia = 0;

export function agora(): Date {
    return FIXED_NOW ? new Date(FIXED_NOW) : new Date();
}

export function agoraSQL(): string {
    return agora().toISOString().replace('T', ' ').slice(0, 19);
}

export function dataBR(iso: string): string {
    const [a, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
}

// Sufixo de protocolo: aleatório em uso real, sequencial com relógio fixo.
export function sufixoProtocolo(): string {
    const n = FIXED_NOW ? ++sequencia % 1000 : Math.floor(Math.random() * 1000);
    return n.toString().padStart(3, '0');
}
