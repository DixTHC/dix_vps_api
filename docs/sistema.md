# Rotas de sistema (`/v1/system`)

Coletam métricas do **host onde a API está rodando**.

| Plataforma | Fonte principal |
|---|---|
| **Linux (VPS/AWS)** | `/proc`, `df -kP`, `ss -lntup`, `ps`, `/proc/net/dev`, IMDSv2 |
| **Windows (dev)** | `os.cpus`, `fs.statfs`, `netstat`, `tasklist` |

Todas exigem `Authorization: Bearer <accessToken>`.
Segurança: para restringir a administradores, adicione `requireRole('admin')` em `routes/system.routes.js`.

---

## GET `/v1/system`

Resposta (exemplo resumido):
```json
{
  "success": true,
  "system": {
    "hostname": "ip-10-0-0-10",
    "platform": "linux",
    "arch": "x64",
    "type": "Linux",
    "release": "6.1.0",
    "timezone": "UTC",
    "uptimeSeconds": 86400,
    "processUptimeSeconds": 120,
    "nodeVersion": "v22.x",
    "pid": 1234
  },
  "cpu": { "...": "ver /cpu" },
  "memory": { "...": "ver /memory" },
  "disks": [ { "...": "ver /disk" } ],
  "network": { "...": "ver /network" },
  "aws": { "...": "ver /aws" },
  "timestamp": { "unix": 1796349000000, "iso": "2026-12-04T02:00:00.000Z" }
}
```

---

## GET `/v1/system/cpu?sample=200`

| Campo | Tipo | Descrição |
|---|---|---|
| `model` | string | Modelo do processador |
| `speedMHz` | number\|null | Velocidade reportada |
| `cores` | integer | Número de núcleos |
| `sampleMs` | integer | Janela de amostragem efetiva |
| `usagePercent` | number (0–100) | Uso total |
| `perCore[]` | array | `{ core, usagePercent }` |
| `loadAverage` | object | `{ one, five, fifteen }` |

> No Windows a amostra mínima é 300ms (granularidade do SO); padrão 750ms.

---

## GET `/v1/system/memory`

| Campo | Tipo | Descrição |
|---|---|---|
| `totalBytes` | number | RAM total |
| `usedBytes` | number | Usada (`total - available`) |
| `freeBytes` | number | Livre (SO) |
| `availableBytes` | number | Disponível (Linux: `MemAvailable`) |
| `usagePercent` | number | Percentual usado |
| `buffersBytes` | number | Buffers (Linux) |
| `cachedBytes` | number | Cache (Linux) |
| `swap` | object | `{ totalBytes, freeBytes, usedBytes, usagePercent }` |

---

## GET `/v1/system/disk`

Array de:
| Campo | Tipo |
|---|---|
| `filesystem` | string |
| `mount` | string |
| `totalBytes` | number |
| `usedBytes` | number |
| `availableBytes` | number |
| `usagePercent` | number |

---

## GET `/v1/system/ports`

Array de:
| Campo | Tipo | Observação |
|---|---|---|
| `protocol` | string | `tcp`, `tcp6`, `udp`, `udp6` |
| `state` | string | ex.: `LISTEN` |
| `address` | string | Endereço local |
| `port` | integer | Porta |
| `peer` | string\|null | Par (Linux) |
| `process` | string\|null | Nome do processo |
| `pid` | integer\|null | PID |

---

## GET `/v1/system/network`

```json
{
  "interfaces": [
    {
      "name": "eth0",
      "addresses": [
        { "address": "10.0.0.10", "family": "IPv4", "mac": "0a:...", "internal": false, "cidr": "10.0.0.10/24" }
      ]
    }
  ],
  "counters": [
    { "name": "eth0", "rxBytes": 123, "rxPackets": 4, "txBytes": 567, "txPackets": 8 }
  ],
  "totals": { "rxBytes": 123, "txBytes": 567 }
}
```
`counters`/`totals` são `[]`/`null` no Windows.

---

## GET `/v1/system/processes?limit=10`

`limit`: 1–50 (padrão 10).

**Linux**
```json
{ "pid": 1234, "ppid": 1, "name": "node", "cpuPercent": 12.3, "memoryPercent": 2.1, "rssBytes": 104857600, "elapsed": "01:23:45" }
```

**Windows**
```json
{ "name": "chrome.exe", "pid": 19524, "session": "Console", "sessionNumber": 1, "memoryBytes": 598286336, "status": null, "user": null }
```

---

## GET `/v1/system/aws`

**Na AWS (IMDSv2 habilitado)**
```json
{
  "available": true,
  "instanceId": "i-0123456789abcdef0",
  "instanceType": "t3.micro",
  "region": "sa-east-1",
  "availabilityZone": "sa-east-1a",
  "publicIpv4": "203.0.113.10",
  "privateIpv4": "10.0.0.10",
  "amiId": "ami-0123456789abcdef0"
}
```

**Fora da AWS**
```json
{ "available": false, "reason": "unreachable" }
```
`reason` pode ser `unreachable`, `timeout` ou `disabled` (`AWS_IMDS_ENABLED=false`).

Metadados são cacheados por 5 minutos.

---

## Erros

| HTTP | Código | Quando |
|---|---|---|
| 401 | `UNAUTHORIZED` | Sem Bearer token |
| 401 | `INVALID_TOKEN` | Token inválido/expirado |
| 500 | `SYSTEM_METRICS_ERROR` | Falha na coleta |

Falhas de comandos externos (ex.: `ss`, `ps`) são tratadas com retorno parcial/vazio, sem derrubar a API.