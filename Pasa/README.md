# Automação PASA — Demonstrativo de Pagamento e Análise de Conta

Réplica da automação `Postal_Saúde/` para a operadora **PASA/AMS VALE** (ANS 331988) no
**Portal Conecta Saúde** (portal Benner). Cada unidade da rede tem o próprio login; a
automação roda **uma conta de cada vez** e baixa, em XML:

- **Demonstrativo de Pagamento** (por competência, mês a mês)
- **Demonstrativo de Análise de Conta** (por número de protocolo, lido do XML de Pagamento)

Só a operadora que casa com `OPERADORA_FILTRO` (padrão `PASA`) é processada; as demais
operadoras do dropdown (ASSEFAZ, FAPES, TELOS, ...) são ignoradas.

## Contas

Os logins ficam em `contas.local.json` (fora do git), um por unidade:

```json
[
  { "id": "pb", "subclinica": "PB", "email": "...", "senha": "..." }
]
```

Contas da Pronto Baby (prestador visto no portal após o login):

| id | subclinica | prestador |
|---|---|---|
| pb | PB | PRONTOBABY HOSPITAL DA CRIANCA LTDA |
| iep | IEP | IEP INSTITUTO DE ESPECIALIDADES PEDIATRICAS EPP |
| barra | Barra | CLINICA PEDIATRICA DA BARRA LTDA |
| home | Home | HOMEBABY HOMECARE DA CRIANCA ATENDIMENTO MEDICO DOMICILIAR LTDA |
| cpl | CPL | IPANEMA SERVICOS DE ASSISTENCIA MEDICO CIRURGICA INFANTIL |

## Instalação

```bash
npm install
```

## Configuração (`.env`)

```
CLINIC_NAME=Pronto Baby
CONVENIO_PASTA=Pasa
OPERADORA_FILTRO=PASA
START_MONTH_YEAR=01/2026
END_MONTH_YEAR=10/2026
WINDOW_MODE=headless
```

## Uso

```bash
npm start                    # todas as contas, uma de cada vez
node src/index.js pb         # só uma conta
node src/index.js pb,iep     # algumas contas, na ordem dada
npm run listar               # só login: mostra prestador e operadoras de cada conta
```

## Pastas

Cada **login** define `clinica` + `subclinica` (unidade). O robô varre **todas** as operadoras
do select2 e grava separado por nome da operadora:

```
Arquivos_Dowloads_Clínicas/
  Pronto Baby/                    ← clinica (campo clinica da conta)
    ASSEFAZ/                      ← operadora (dropdown)
      PB/                         ← subclinica deste login
        Demonstrativo de Pagamento/Pagamento_04-2026.xml
        Demonstrativo de Conta/AnaliseConta_4257691.xml
    FAPES/
      IEP/
        ...
    PASA-AMS VALE/
      Barra/
        ...
    TELOS/
      Home/
        ...
```

Mesma ordem das outras automações Conecta: `{Clínica}/{Convênio=operadora}/{Subclínica}/`.

Logs de cada execução ficam em `logs/execucao-AAAA-MM-DD.log`.

## Observações técnicas

Iguais às da `Postal_Saúde/`: dropdown de operadora em `select2` + Angular, competência
em `bootstrap-datetimepicker`, e "Baixar XML" que abre nova aba com o download ou mostra
toast de erro (`src/core/downloadUtils.js`). O timeout de download é folgado (300s) porque o
portal consulta a operadora antes de gerar o XML.
