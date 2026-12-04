import { applyRoomAction } from "./room-core.mjs";

const json = (status, data) => Response.json(data, { status });

/**
 * One Durable Object per room code. Durable Objects run requests for a single
 * room one at a time, which is what keeps two people claiming at once safe
 * without a database transaction.
 */
export class Room {
  constructor(state) {
    this.state = state;
  }

  async read() {
    const room = await this.state.storage.get("room");
    if (room && Date.now() >= room.expires) {
      await this.state.storage.delete("room");
      return null;
    }
    return room ?? null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const code = url.searchParams.get("code") || "";
    const action = url.searchParams.get("action") || "";
    const token = request.headers.get("x-token") || "";
    const callerId = url.searchParams.get("caller") || "";
    const invite = request.headers.get("x-invite") || "";

    let data = {};
    if (action) {
      try {
        data = await request.json();
      } catch {
        return json(400, { error: "Invalid request" });
      }
    }

    try {
      const room = await this.read();
      const result = applyRoomAction(room, { code, action, token, callerId, invite, data });
      if (result.changed) await this.state.storage.put("room", result.room);
      return json(200, result.response);
    } catch (error) {
      if (!error?.status) console.error("Room action failed", error?.name || error);
      return json(error?.status || 500, { error: error?.status ? error.message : "Unavailable" });
    }
  }
}
