/* Local pass-and-play viewer-anchored orientation: setup selector, primary
 * local house default, neutral canonical fallback and the in-battle toggle. */

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LocalGame from "@/features/game/LocalGame";

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/");
});

function gameBoardStage(): HTMLElement {
  return screen.getByRole("region", { name: "Game board" });
}

describe("LocalGame viewer-anchored orientation", () => {
  it("defaults to the primary local house (Team 1) at the bottom and toggles in battle", () => {
    render(<LocalGame onExit={vi.fn()} />);

    const setupSelect = screen.getByTestId("setup-board-view") as HTMLSelectElement;
    expect(setupSelect.value).toBe("0");
    expect(Array.from(setupSelect.options).map((option) => option.value)).toEqual([
      "neutral",
      "0",
      "1",
    ]);

    // Give Team 2 a non-canonical house so each view option is distinguishable.
    fireEvent.change(screen.getByLabelText("House for team 2"), {
      target: { value: "DRAKONIS" },
    });
    fireEvent.click(screen.getByTestId("start-local"));

    expect(gameBoardStage()).toHaveAttribute("data-rotation-degrees", "180");
    expect(gameBoardStage()).toHaveAttribute("data-viewer-house", "0");
    expect(screen.getByTestId("arena-board")).toHaveAttribute(
      "data-rotation-degrees",
      "180",
    );
    expect(screen.getByTestId("board-rotor").style.transform).toBe("rotate(180deg)");

    const inGame = screen.getByTestId("local-board-view") as HTMLSelectElement;
    // Board view lives in the top arena toolbar, not a sidebar.
    expect(inGame.closest(".arena-toolbar")).not.toBeNull();
    expect(document.querySelector(".game-sidebar")).toBeNull();
    expect(inGame.value).toBe("0");
    expect(Array.from(inGame.options).map((option) => option.value)).toEqual([
      "neutral",
      "0",
      "1",
    ]);

    // Switch the device anchor to Team 2 (Drakonis, house 1 => 120 degrees).
    fireEvent.change(inGame, { target: { value: "1" } });
    expect(gameBoardStage()).toHaveAttribute("data-rotation-degrees", "120");
    expect(gameBoardStage()).toHaveAttribute("data-viewer-house", "1");
    expect(screen.getByTestId("arena-board")).toHaveAttribute(
      "data-rotation-degrees",
      "120",
    );

    // Neutral returns to the canonical 0-degree view.
    fireEvent.change(inGame, { target: { value: "neutral" } });
    expect(gameBoardStage()).toHaveAttribute("data-rotation-degrees", "0");
    expect(gameBoardStage()).not.toHaveAttribute("data-viewer-house");
    expect(screen.getByTestId("board-rotor").style.transform).toBe("rotate(0deg)");
  });

  it("starts in the canonical view when neutral is chosen during setup", () => {
    render(<LocalGame onExit={vi.fn()} />);
    fireEvent.change(screen.getByTestId("setup-board-view"), {
      target: { value: "neutral" },
    });
    fireEvent.click(screen.getByTestId("start-local"));

    expect(gameBoardStage()).toHaveAttribute("data-rotation-degrees", "0");
    expect(gameBoardStage()).not.toHaveAttribute("data-viewer-house");
    expect((screen.getByTestId("local-board-view") as HTMLSelectElement).value).toBe(
      "neutral",
    );
  });

  it("can anchor the battle directly to Team 2 from the setup selector", () => {
    render(<LocalGame onExit={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("House for team 2"), {
      target: { value: "ARCANUM" },
    });
    fireEvent.change(screen.getByTestId("setup-board-view"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("start-local"));

    // Arcanum is logical house 4 => rotation 300 degrees.
    expect(gameBoardStage()).toHaveAttribute("data-rotation-degrees", "300");
    expect(gameBoardStage()).toHaveAttribute("data-viewer-house", "4");
  });
});
