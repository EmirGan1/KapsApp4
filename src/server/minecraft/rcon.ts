import net from "node:net";

export function packet(id: number, type: number, text: string) {
  const body = Buffer.from(text, "utf8");
  const out = Buffer.alloc(body.length + 14);
  out.writeInt32LE(body.length + 10, 0);
  out.writeInt32LE(id, 4);
  out.writeInt32LE(type, 8);
  body.copy(out, 12);
  return out;
}

/** One connection per command; a second request marks the end of split responses. */
export function rcon(
  port: number,
  password: string,
  command: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    let buffer = Buffer.alloc(0),
      response = "",
      authenticated = false,
      done = false;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      socket.destroy();
      error ? reject(error) : resolve(response.replace(/§[0-9a-fk-or]/gi, ""));
    };
    const deadline = setTimeout(
      () =>
        finish(
          new Error(
            "RCON yanıt vermedi. Sunucu ve RCON ayarlarını kontrol edin.",
          ),
        ),
      6000,
    );
    socket.on("connect", () => socket.write(packet(1, 3, password)));
    socket.on("error", () =>
      finish(
        new Error(
          "RCON bağlantısı kurulamadı. Sunucunun açık ve RCON etkin olduğundan emin olun.",
        ),
      ),
    );
    socket.on("end", () =>
      finish(new Error("RCON bağlantısı yanıt tamamlanmadan kapandı.")),
    );
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 4) {
        const length = buffer.readInt32LE(0);
        if (length < 10 || length > 4 * 1024 * 1024)
          return finish(new Error("Geçersiz RCON paketi."));
        if (buffer.length < length + 4) return;
        const id = buffer.readInt32LE(4),
          type = buffer.readInt32LE(8);
        const text = buffer.subarray(12, length + 2).toString("utf8");
        buffer = buffer.subarray(length + 4);
        if (id === -1)
          return finish(new Error("RCON parolası kabul edilmedi."));
        if (!authenticated && id === 1 && type === 2) {
          authenticated = true;
          socket.write(packet(2, 2, command));
          socket.write(packet(3, 2, ""));
        } else if (authenticated && id === 2) {
          response += text;
          if (response.length > 1024 * 1024)
            return finish(new Error("Konsol yanıtı çok büyük."));
        } else if (authenticated && id === 3) finish();
      }
    });
  });
}
