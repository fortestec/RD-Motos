# RD Motos — Especificação de Segurança Firestore

## Invariantes de Dados
1. Todo documento em `workshopSettings`, `inventory`, `quotes` e `serviceOrders` pertence a um único `ownerId` igual a `request.auth.uid`.
2. Nenhum usuário não autenticado ou com `email_verified != true` pode ler ou gravar qualquer documento.
3. Todas as chaves devem corresponder estritamente ao schema de `firebase-blueprint.json` (`hasAll` + `hasOnly` na criação; `affectedKeys().hasOnly(...)` na atualização).
4. `ownerId` e `createdAt` são imutáveis após a criação. `createdAt` e `updatedAt` devem corresponder a `request.time`.
5. IDs de documentos devem respeitar `^[a-zA-Z0-9_\-]+$` com tamanho máximo de 128 caracteres.
6. Estados terminais (`status == 'Recusado'` em `quotes`, `status == 'Entregue'` em `serviceOrders`) bloqueiam edições subsequentes.
7. Listas (`items`) são limitadas a 50 elementos com validação de mapa e tipos numéricos positivos/não negativos.
8. Consultas `list` obrigam `resource.data.ownerId == request.auth.uid` no próprio servidor de regras.

## Payloads Maliciosos Testados (Dirty Dozen)
1. **Identity Spoofing**: Criar item de estoque com `ownerId` diferente de `request.auth.uid` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Criar orçamento com campo fantasma `isApprovedAdmin: true` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Escrever com `email_verified: false` -> `PERMISSION_DENIED`.
4. **ID Poisoning**: Gravar documento com ID contendo `/` ou >128 chars -> `PERMISSION_DENIED`.
5. **Timestamp Forgery**: Enviar `createdAt` retroativo diferente de `request.time` -> `PERMISSION_DENIED`.
6. **Immutable Owner Mutation**: Tentar alterar `ownerId` em um `update` -> `PERMISSION_DENIED`.
7. **Immutable CreatedAt Mutation**: Tentar alterar `createdAt` em um `update` -> `PERMISSION_DENIED`.
8. **Negative Quantity/Price Abuse**: Enviar `quantity: -5` ou `salePrice: -10` no estoque -> `PERMISSION_DENIED`.
9. **Terminal State Bypass (OS)**: Atualizar uma Ordem de Serviço já marcada como `Entregue` -> `PERMISSION_DENIED`.
10. **Terminal State Bypass (Orçamento)**: Atualizar um Orçamento já marcado como `Recusado` -> `PERMISSION_DENIED`.
11. **Array Overflow / Type Poisoning**: Enviar `items` com >50 elementos ou `items[0]` string em vez de mapa -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Executar `list` em `inventory` ou `quotes` sem filtro `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
