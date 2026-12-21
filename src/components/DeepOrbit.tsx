import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";
import type { Socket } from "socket.io-client";
import { mount } from "./orbitUI.js";
import "./orbit.css";

export default function DeepOrbit({
  socket,
  onExit,
}: {
  socket: Socket | null;
  onExit: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const exit = useRef(onExit);
  exit.current = onExit;
  useEffect(() => mount(root.current!, socket, () => exit.current()), [socket]);
  return createPortal(<div className="deep-orbit" ref={root} />, document.body);
}
