import type { GameMode, WorldType } from "./blocks";

/**
 * Сетевая игра поверх WebRTC DataChannel.
 * Работает в одной сети Radmin VPN напрямую (host-кандидаты 26.x.x.x);
 * STUN-серверы добавляют внешние кандидаты на всякий случай.
 * Сигналинг — ручной: игроки обмениваются короткими кодами (как паролями).
 */

export type NetMsg =
  | { t: "hello"; name: string }
  | {
      t: "world";
      type: WorldType;
      seed: string | number;
      mode: GameMode;
      edits: [number, number, number, number][];
      spawn: [number, number, number];
    }
  | { t: "pos"; x: number; y: number; z: number; yaw: number; pitch: number }
  | { t: "blk"; x: number; y: number; z: number; id: number }
  | { t: "msg"; text: string }
  | { t: "typing" }
  | { t: "cmd"; c: string; a?: string }
  | { t: "bye" };

const RTC_CFG: RTCConfiguration = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  ],
};

const enc = (o: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const dec = (s: string) => JSON.parse(decodeURIComponent(escape(atob(s.trim()))));

/** Дождаться завершения сбора ICE-кандидатов (или таймаут 2.5 с) */
async function waitIce(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((res) => {
    const to = setTimeout(res, 2500);
    const check = () => {
      if (pc.iceGatheringState === "complete") {
        clearTimeout(to);
        pc.removeEventListener("icegatheringstatechange", check);
        res();
      }
    };
    pc.addEventListener("icegatheringstatechange", check);
  });
}

export class NetSession {
  readonly isHost: boolean;
  name: string;
  open = false;
  onOpen: (() => void) | null = null;
  onMsg: ((m: NetMsg) => void) | null = null;
  onClose: (() => void) | null = null;
  private pc: RTCPeerConnection;
  private dc: RTCDataChannel | null = null;

  private constructor(isHost: boolean, name: string) {
    this.isHost = isHost;
    this.name = name;
    this.pc = new RTCPeerConnection(RTC_CFG);
    this.pc.onconnectionstatechange = () => {
      if (["failed", "disconnected", "closed"].includes(this.pc.connectionState)) {
        this.open = false;
        this.onClose?.();
      }
    };
  }

  /** Хост: создать сессию и код-приглашение */
  static async host(name: string): Promise<NetSession> {
    const s = new NetSession(true, name);
    s.dc = s.pc.createDataChannel("mc", { ordered: true });
    s.wire(s.dc);
    await s.pc.setLocalDescription(await s.pc.createOffer());
    await waitIce(s.pc);
    return s;
  }

  /** Гость: принять приглашение и создать код-ответ */
  static async join(name: string, invite: string): Promise<NetSession> {
    const s = new NetSession(false, name);
    s.pc.ondatachannel = (e) => {
      s.dc = e.channel;
      s.wire(e.channel);
    };
    await s.pc.setRemoteDescription(dec(invite));
    await s.pc.setLocalDescription(await s.pc.createAnswer());
    await waitIce(s.pc);
    return s;
  }

  inviteCode() {
    return enc(this.pc.localDescription);
  }

  answerCode() {
    return enc(this.pc.localDescription);
  }

  async acceptAnswer(code: string) {
    await this.pc.setRemoteDescription(dec(code));
  }

  private wire(dc: RTCDataChannel) {
    dc.onopen = () => {
      this.open = true;
      this.onOpen?.();
    };
    dc.onclose = () => {
      this.open = false;
      this.onClose?.();
    };
    dc.onmessage = (e) => {
      try {
        this.onMsg?.(JSON.parse(e.data as string));
      } catch {
        /* мусор игнорируем */
      }
    };
  }

  send(m: NetMsg) {
    if (this.dc && this.dc.readyState === "open") {
      try {
        this.dc.send(JSON.stringify(m));
      } catch {
        /* канал мог закрыться */
      }
    }
  }

  close() {
    try {
      this.send({ t: "bye" });
      this.dc?.close();
      this.pc.close();
    } catch {
      /* уже закрыто */
    }
  }
}
