import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HouseCharacterCoin, {
  CHARACTER_COIN_RING_RADIUS,
} from "@/animations/coins/HouseCharacterCoin";
import type { TokenView } from "@/types";

const token: TokenView = {
  id: "team_1:token:0",
  team_id: "team_1",
  index: 0,
  state: "MAIN_TRACK",
  progress: 8,
  cell: 8,
};

function renderCoin(scale: number, interactive = true, onActivate = vi.fn()) {
  render(
    <svg>
      <HouseCharacterCoin
        token={token}
        houseIndex={0}
        houseName="Valkyrie"
        teamId="team_1"
        colourHex="#e63946"
        x={300}
        y={300}
        scale={scale}
        kind="track"
        movable={interactive}
        selected={false}
        interactive={interactive}
        onActivate={interactive ? onActivate : undefined}
      />
    </svg>,
  );
  return onActivate;
}

describe("HouseCharacterCoin dynamic scale", () => {
  it("scales the hit target, halo and badge with the token layout scale", () => {
    const onActivate = renderCoin(1 / 6);
    const tokenNode = screen.getByTestId("token");
    const expectedRadius = CHARACTER_COIN_RING_RADIUS / 6;
    const hit = tokenNode.querySelector(".character-coin__hit");
    expect(Number(hit?.getAttribute("r"))).toBeCloseTo(expectedRadius, 6);
    expect(hit).toHaveClass("character-coin__hit--active");
    expect(Number(tokenNode.querySelector(".token-halo")?.getAttribute("r"))).toBeCloseTo(
      expectedRadius,
      6,
    );
    expect(tokenNode.querySelector(".character-coin__badge")?.getAttribute("transform")).toBe(
      `translate(${9.6 * (1 / 6)} ${9.6 * (1 / 6)}) scale(${1 / 6})`,
    );
    fireEvent.click(tokenNode);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it("scales non-interactive tokens too and leaves their hit target click-through", () => {
    renderCoin(0.5, false);
    const tokenNode = screen.getByTestId("token");
    const hit = tokenNode.querySelector(".character-coin__hit");
    expect(Number(hit?.getAttribute("r"))).toBeCloseTo(CHARACTER_COIN_RING_RADIUS * 0.5, 6);
    expect(hit).not.toHaveClass("character-coin__hit--active");
    expect(tokenNode).not.toHaveAttribute("role");
  });
});
