import { useEffect, useRef, type MutableRefObject } from "react";
import { Container, Graphics, Text } from "pixi.js";
import { stableAgentHash } from "../AgentAvatar";
import type { Agent } from "../../types";
import type { AgentAnimState } from "./agentSprites";

/** Status → emoji icon text */
const STATUS_ICONS: Record<string, string> = {
  working: "\u2328", // ⌨ keyboard
  break: "\u2615", // ☕ coffee
  idle: "\ud83d\udca4", // 💤 sleep
};

const BUBBLE_BG_ALPHA = 0.6;
const BUBBLE_BORDER_COLORS: Record<string, number> = {
  working: 0x4ade80,
  break: 0xfacc15,
  idle: 0x94a3b8,
};

interface BubbleState {
  container: Container;
  currentStatus: string | null;
  alpha: number;
  targetAlpha: number;
}

export function useUILayer(
  loading: boolean,
  uiLayerRef: MutableRefObject<Container | null>,
  agentSpritesRef: MutableRefObject<Map<string, Container>>,
  agentAnimRef: MutableRefObject<Map<string, AgentAnimState>>,
  agentsRef: MutableRefObject<Agent[]>,
) {
  const bubblesRef = useRef<Map<string, BubbleState>>(new Map());

  useEffect(() => {
    if (loading) return;

    const bubbles = bubblesRef.current;
    return () => {
      bubbles.forEach((b) => b.container.destroy({ children: true }));
      bubbles.clear();
    };
  }, [loading, uiLayerRef]);

  function createBubble(layer: Container, status: string): Container {
    const cont = new Container();

    // Background pill
    const bg = new Graphics();
    const borderColor = BUBBLE_BORDER_COLORS[status] ?? 0x94a3b8;
    bg.roundRect(-10, -10, 20, 20, 4).fill({ color: 0x000000, alpha: BUBBLE_BG_ALPHA });
    bg.roundRect(-10, -10, 20, 20, 4).stroke({ color: borderColor, alpha: 0.4, width: 1 });
    cont.addChild(bg);

    // Tail triangle
    const tail = new Graphics();
    tail
      .poly([
        { x: -3, y: 10 },
        { x: 3, y: 10 },
        { x: 0, y: 15 },
      ])
      .fill({ color: 0x000000, alpha: BUBBLE_BG_ALPHA });
    cont.addChild(tail);

    // Icon text
    const icon = STATUS_ICONS[status];
    if (icon) {
      const text = new Text({
        text: icon,
        style: {
          fontSize: 12,
          fill: 0xffffff,
        },
      });
      text.anchor.set(0.5, 0.5);
      cont.addChild(text);
    }

    layer.addChild(cont);
    return cont;
  }

  function updateBubbles() {
    const layer = uiLayerRef.current;
    if (!layer) return;

    agentSpritesRef.current.forEach((sprite, id) => {
      const agent = agentsRef.current.find((a) => a.id === id);
      if (!agent) return;
      const anim = agentAnimRef.current.get(id);

      // Determine if agent is moving (no bubble while walking)
      const isMoving = anim != null && anim.path.length > 0 && anim.pathIdx < anim.path.length - 1;
      const shouldShow =
        !isMoving && (agent.status === "working" || agent.status === "break" || agent.status === "idle");
      const desiredStatus = shouldShow ? agent.status : null;

      let bubble = bubblesRef.current.get(id);

      // Create or recreate bubble if status changed
      if (desiredStatus && (!bubble || bubble.currentStatus !== desiredStatus)) {
        if (bubble) {
          bubble.container.destroy({ children: true });
        }
        const cont = createBubble(layer, desiredStatus);
        bubble = { container: cont, currentStatus: desiredStatus, alpha: 0, targetAlpha: 1 };
        bubblesRef.current.set(id, bubble);
      }

      if (!bubble) return;

      // Fade target
      bubble.targetAlpha = desiredStatus ? 1 : 0;

      // Smooth fade
      const fadeSpeed = bubble.targetAlpha > bubble.alpha ? 0.05 : 0.08;
      bubble.alpha += (bubble.targetAlpha - bubble.alpha) * fadeSpeed;
      bubble.container.alpha = bubble.alpha;

      // Remove when fully faded
      if (bubble.alpha < 0.01 && bubble.targetAlpha === 0) {
        bubble.container.destroy({ children: true });
        bubblesRef.current.delete(id);
        return;
      }

      // Position above agent
      bubble.container.x = sprite.x;
      bubble.container.y = sprite.y - 38;

      // Gentle float
      const hash = stableAgentHash(id);
      bubble.container.y += Math.sin(Date.now() * 0.001 + hash) * 1;
    });

    // Clean up bubbles for departed agents
    const agentIds = new Set(agentsRef.current.map((a) => a.id));
    for (const [id, bubble] of bubblesRef.current) {
      if (!agentIds.has(id)) {
        bubble.container.destroy({ children: true });
        bubblesRef.current.delete(id);
      }
    }
  }

  return { updateBubbles };
}
