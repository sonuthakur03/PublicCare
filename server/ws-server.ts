import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import * as http from 'http';
import jwt from 'jsonwebtoken';
import { prisma } from '../src/lib/prisma';

const PORT = Number(process.env.WS_PORT || 3001);
const MAX_MESSAGE_LENGTH = 1000;
const MESSAGE_RATE_LIMIT = 20;
const MESSAGE_RATE_WINDOW_MS = 60_000;

interface ClientMeta {
  ws: WebSocket;
  id: string;
  userId: string;
  userName: string;
  isAnonymous: boolean;
  roomKey: string;
  ipSubnet: string;
  lat?: number;
  lng?: number;
  messageTimestamps: number[];
}

interface AccessTokenPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
  tokenType?: string;
}

const clients = new Set<ClientMeta>();

function getAllowedOrigins(): string[] {
  return (process.env.WS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function resolveCorsOrigin(req: http.IncomingMessage): string | null {
  const origin = req.headers.origin;
  const allowed = getAllowedOrigins();

  if (allowed.length === 0) {
    return process.env.NODE_ENV === 'production' ? null : '*';
  }

  if (origin && allowed.includes(origin)) {
    return origin;
  }

  return null;
}

function readAccessToken(req: http.IncomingMessage): AccessTokenPayload | null {
  const secret = process.env.JWT_SECRET;
  if (!secret) return null;

  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('cp_access_token='));

  if (!match) return null;

  const token = decodeURIComponent(match.slice('cp_access_token='.length));
  if (!token) return null;

  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as AccessTokenPayload;
    if (payload.tokenType === 'refresh') return null;
    return payload;
  } catch {
    return null;
  }
}

const server = http.createServer((req, res) => {
  const corsOrigin = resolveCorsOrigin(req);
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'ok', service: 'PublicCare WebSocket DB Chat Server', activeClients: clients.size }));
});

const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });

function getIpSubnet(req: http.IncomingMessage): string {
  let ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
  if (ip.includes(',')) {
    ip = ip.split(',')[0].trim();
  }
  if (ip.startsWith('::ffff:')) {
    ip = ip.replace('::ffff:', '');
  }
  const parts = ip.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  return 'Lalitpur-Municipal-Net';
}

function getRoomKey(ipSubnet: string, lat?: number, lng?: number): string {
  if (lat && lng && !isNaN(lat) && !isNaN(lng)) {
    const latGrid = Math.round(lat * 100) / 100;
    const lngGrid = Math.round(lng * 100) / 100;
    return `room:geo_${latGrid}_${lngGrid}`;
  }
  return `room:net_${ipSubnet.replace(/[^a-zA-Z0-9]/g, '_')}`;
}

wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  const ipSubnet = getIpSubnet(req);
  const auth = readAccessToken(req);
  const meta: ClientMeta = {
    ws,
    id: `client_${randomUUID().slice(0, 8)}`,
    userId: auth?.userId || 'guest',
    userName: auth?.name || 'Anonymous Citizen',
    isAnonymous: true,
    roomKey: getRoomKey(ipSubnet),
    ipSubnet,
    messageTimestamps: [],
  };

  clients.add(meta);

  ws.on('error', (err) => {
    console.error('WS client error:', err);
  });

  ws.on('message', async (messageRaw: string) => {
    try {
      const data = JSON.parse(messageRaw.toString());

      if (data.type === 'JOIN') {
        const roomKey = getRoomKey(meta.ipSubnet, data.lat, data.lng);
        // Identity is derived from the signed session cookie, never from client input.
        meta.isAnonymous = Boolean(data.isAnonymous);
        meta.roomKey = roomKey;
        meta.lat = typeof data.lat === 'number' ? data.lat : undefined;
        meta.lng = typeof data.lng === 'number' ? data.lng : undefined;

        try {
          const dbMessages = await prisma.chatMessage.findMany({
            where: { roomKey },
            orderBy: { createdAt: 'asc' },
            take: 50,
            include: { user: { select: { id: true, name: true, role: true } } },
          });

          const formattedMessages = dbMessages.map((m) => ({
            id: m.id,
            senderId: m.userId || 'guest',
            senderName: m.senderName,
            isAnonymous: m.isAnonymous,
            text: m.text,
            timestamp: m.createdAt.toISOString(),
            roomKey: m.roomKey,
            ipSubnet: m.ipSubnet,
          }));

          ws.send(
            JSON.stringify({
              type: 'HISTORY',
              roomKey,
              ipSubnet: meta.ipSubnet,
              messages: formattedMessages,
              onlineCount: getRoomOnlineCount(roomKey),
            })
          );
        } catch (dbErr) {
          console.warn('DB history query error:', dbErr);
          ws.send(
            JSON.stringify({
              type: 'HISTORY',
              roomKey,
              ipSubnet: meta.ipSubnet,
              messages: [],
              onlineCount: getRoomOnlineCount(roomKey),
            })
          );
        }

        broadcastToRoom(roomKey, {
          type: 'USER_JOINED',
          onlineCount: getRoomOnlineCount(roomKey),
          user: meta.isAnonymous ? `Anon Citizen #${meta.id.substring(7, 11)}` : meta.userName,
        });
      } else if (data.type === 'MESSAGE') {
        if (typeof data.text !== 'string' || !data.text.trim()) return;

        const now = Date.now();
        meta.messageTimestamps = meta.messageTimestamps.filter(
          (timestamp) => now - timestamp < MESSAGE_RATE_WINDOW_MS
        );
        if (meta.messageTimestamps.length >= MESSAGE_RATE_LIMIT) {
          ws.send(JSON.stringify({ type: 'ERROR', error: 'Rate limit exceeded. Please slow down.' }));
          return;
        }
        meta.messageTimestamps.push(now);

        const isAnon = Boolean(data.isAnonymous);
        const displayName = isAnon
          ? `Anon Citizen #${meta.id.substring(7, 11)}`
          : meta.userName || 'Logged-In Citizen';

        let savedMessage;
        try {
          let validUserId: string | undefined = undefined;
          if (meta.userId && meta.userId !== 'guest') {
            const userExists = await prisma.user.findUnique({ where: { id: meta.userId } });
            if (userExists) validUserId = userExists.id;
          }

          const dbRecord = await prisma.chatMessage.create({
            data: {
              userId: validUserId,
              senderName: displayName,
              isAnonymous: isAnon,
              text: data.text.trim().slice(0, MAX_MESSAGE_LENGTH),
              roomKey: meta.roomKey,
              ipSubnet: meta.ipSubnet,
              locationLat: meta.lat || null,
              locationLng: meta.lng || null,
            },
          });

          savedMessage = {
            id: dbRecord.id,
            senderId: meta.userId,
            senderName: dbRecord.senderName,
            isAnonymous: dbRecord.isAnonymous,
            text: dbRecord.text,
            timestamp: dbRecord.createdAt.toISOString(),
            roomKey: dbRecord.roomKey,
            ipSubnet: dbRecord.ipSubnet,
          };
        } catch (dbErr) {
          console.error('Failed to persist chat message in Prisma:', dbErr);
          savedMessage = {
            id: `msg_${randomUUID()}`,
            senderId: meta.userId,
            senderName: displayName,
            isAnonymous: isAnon,
            text: data.text.trim().slice(0, MAX_MESSAGE_LENGTH),
            timestamp: new Date().toISOString(),
            roomKey: meta.roomKey,
            ipSubnet: meta.ipSubnet,
          };
        }

        broadcastToRoom(meta.roomKey, {
          type: 'NEW_MESSAGE',
          message: savedMessage,
        });
      }
    } catch (err) {
      console.error('WS message error:', err);
    }
  });

  ws.on('close', () => {
    clients.delete(meta);
    broadcastToRoom(meta.roomKey, {
      type: 'USER_LEFT',
      onlineCount: getRoomOnlineCount(meta.roomKey),
    });
  });
});

function getRoomOnlineCount(roomKey: string): number {
  let count = 0;
  for (const c of clients) {
    if (c.roomKey === roomKey && c.ws.readyState === WebSocket.OPEN) {
      count++;
    }
  }
  return count;
}

function broadcastToRoom(roomKey: string, payload: any) {
  const jsonStr = JSON.stringify(payload);
  for (const c of clients) {
    if (c.roomKey === roomKey && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(jsonStr);
    }
  }
}

server.listen(PORT, () => {
  console.log(`[PublicCare WS] WebSocket server with Prisma DB running on ws://localhost:${PORT}`);
});

async function shutdown(signal: string) {
  console.log(`[PublicCare WS] Received ${signal}. Shutting down gracefully...`);
  wss.close();
  server.close();
  await prisma.$disconnect().catch(() => undefined);
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
