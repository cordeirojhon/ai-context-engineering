import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comprimirJanela, paraMensagem, type MensagemPersistida } from '../../memoria/janela.ts';

const msgs = (n: number): MensagemPersistida[] =>
    Array.from({ length: n }, (_, i) => ({ id: i + 1, role: i % 2 ? 'assistant' : 'user', content: `m${i + 1}`, origem: 'modelo' }));

test('dentro do limite, nada é resumido', async () => {
    const r = await comprimirJanela('', 0, msgs(4), { maxTokens: 3000, maxInteracoes: 2 }, async () => assert.fail('não deveria resumir'));
    assert.equal(r.comprimiu, false);
    assert.equal(r.recentes.length, 4);
});

test('acima do limite, a metade antiga vira resumo incremental e o corte preserva pares', async () => {
    let recebido: { mensagens: string[]; anterior: string } | undefined;
    const r = await comprimirJanela('resumo anterior', 0, msgs(6), { maxTokens: 3000, maxInteracoes: 2 }, async (m, anterior) => {
        recebido = { mensagens: m.map(x => x.content), anterior };
        return 'novo resumo';
    });
    assert.equal(r.comprimiu, true);
    assert.deepEqual(recebido, { mensagens: ['m1', 'm2', 'm3', 'm4'], anterior: 'resumo anterior' }, 'corte par (4) e resumo anterior incorporado');
    assert.equal(r.resumo, 'novo resumo');
    assert.equal(r.resumoAteId, 4, 'ponto de corte persistível');
    assert.deepEqual(r.recentes.map(m => m.content), ['m5', 'm6']);
    assert.equal(r.recentes[0].role, 'user', 'a janela recomeça numa pergunta');
});

test('limite de tokens também dispara a compressão', async () => {
    const longas = msgs(4).map(m => ({ ...m, content: 'x'.repeat(3000) }));
    const r = await comprimirJanela('', 0, longas, { maxTokens: 1000, maxInteracoes: 10 }, async () => 'resumo');
    assert.equal(r.comprimiu, true);
});

test('histórico enviado ao modelo perde as citações [n] das respostas anteriores', () => {
    assert.equal(paraMensagem({ role: 'assistant', content: 'O De/Para compara cenários [1][2]. Veja o Dashboard [3].' }).content,
        'O De/Para compara cenários. Veja o Dashboard.');
    assert.equal(paraMensagem({ role: 'assistant', content: 'Seu protocolo é X [M1]. Você citou Campinas [H].' }).content, 'Seu protocolo é X. Você citou Campinas.');
    assert.equal(paraMensagem({ role: 'user', content: 'o que diz o [1]?' }).content, 'o que diz o [1]?');
});
