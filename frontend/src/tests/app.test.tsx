/* App shell navigation, session chip and the offline pass-and-play flow. */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/app/App";
import LocalGame from "@/features/game/LocalGame";
import { SESSION_STORAGE_KEY } from "@/features/online/session";
import { mulberry32 } from "@/game/localEngine";
import type { Session } from "@/types";
import { installFetch } from "./testUtils";

const SESSION: Session = {
  token: "access-token-1",
  refreshToken: "refresh-token-1",
  playerId: "player-host",
  username: "astra",
  displayName: "Astra",
};

/** Find a seed whose first local rolls match, after the two creation draws. */
function seedForRolls(rolls: number[]): number {
  for (let seed = 1; seed < 5_000_000; seed += 1) {
    const rng = mulberry32(seed);
    rng(); // duo seat order draw (unused for solo teams)
    rng(); // tie-break shuffle for two teams
    const actual = rolls.map(() => Math.floor(rng() * 6) + 1);
    if (actual.every((value, index) => value === rolls[index])) return seed;
  }
  throw new Error("No matching seed found");
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/* --------------------------------- App ---------------------------------- */

describe("App shell", () => {
  it("renders the home hero, feature cards and rules for a signed-in player", () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    render(<App />);
    expect(screen.getByTestId("home-screen")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ludo Battle Arena");
    expect(screen.getByText("Command your house. Claim the citadel.")).toBeInTheDocument();
    expect(screen.getByTestId("home-screen")).toHaveTextContent("2–6 houses");
    expect(screen.getByTestId("home-screen")).toHaveTextContent("60-cell Balanced board");

    const features = screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);
    expect(features).toEqual(
      expect.arrayContaining([
        "Six rival houses",
        "Live, server-authoritative battles",
        "Fair by design",
        "How a turn unfolds",
      ]),
    );
    expect(screen.getByText(/A 1 or 6 lets you release a token from base/)).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).getByRole("button", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("button", { name: "Pass & Play" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(nav).queryByRole("button", { name: "Profile" })).not.toBeInTheDocument();
    expect(screen.getByTestId("user-chip")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ludo Battle Arena home" })).toBeInTheDocument();
  });

  it("navigates between home, offline pass-and-play and the online arena", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "none" } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      return undefined;
    });
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Primary" });

    fireEvent.click(within(nav).getByRole("button", { name: "Pass & Play" }));
    expect(screen.getByTestId("local-setup")).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Pass & Play" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByTestId("home-screen")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Back home/ }));
    expect(screen.getByTestId("home-screen")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Play Local Pass & Play" }));
    expect(screen.getByTestId("local-setup")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ludo Battle Arena home" }));
    expect(screen.getByTestId("home-screen")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Enter Online Arena" }));
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    expect(screen.queryByTestId("auth-panel")).not.toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Online Arena" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    fireEvent.click(within(nav).getByRole("button", { name: "Home" }));
    fireEvent.click(within(nav).getByRole("button", { name: "Online Arena" }));
    await waitFor(() => expect(screen.getByTestId("online-hub")).toBeInTheDocument());
    expect(screen.queryByTestId("auth-panel")).not.toBeInTheDocument();
  });

  it("shows a persisted session chip, opens the profile page and signs out there", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/auth/me") {
        return {
          body: {
            id: SESSION.playerId,
            username: SESSION.username,
            display_name: SESSION.displayName,
            email: "astra@example.com",
            avatar_url: null,
            account_status: "ACTIVE",
          },
        };
      }
      if (call.method === "GET" && call.path === "/api/v1/auth/sessions") return { body: [] };
      if (call.method === "POST" && call.path === "/api/v1/auth/logout") {
        return { body: { message: "Logged out" } };
      }
      return undefined;
    });
    render(<App />);

    const chip = screen.getByTestId("user-chip");
    expect(chip).toHaveTextContent("Astra");
    expect(within(chip).getByText("A")).toHaveClass("user-chip__avatar");
    expect(within(chip).queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();

    fireEvent.click(chip);
    await waitFor(() => expect(screen.getByTestId("profile-screen")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("profile-logout"));
    await waitFor(() => expect(screen.getByTestId("auth-panel")).toBeInTheDocument());
    expect(screen.queryByTestId("user-chip")).not.toBeInTheDocument();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();

    await waitFor(() =>
      expect(calls.some((call) => call.path === "/api/v1/auth/logout")).toBe(true),
    );
    const logoutCall = calls.find((call) => call.path === "/api/v1/auth/logout")!;
    expect(logoutCall.method).toBe("POST");
    expect(logoutCall.body).toEqual({ refresh_token: SESSION.refreshToken });
    expect(logoutCall.headers.Authorization).toBeUndefined();
  });

  it("still clears the local session when the logout request fails", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    installFetch(() => {
      throw new Error("server down");
    });
    render(<App />);
    fireEvent.click(screen.getByTestId("user-chip"));
    await waitFor(() => expect(screen.getByTestId("profile-screen")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("profile-logout"));
    await waitFor(() => expect(screen.queryByTestId("user-chip")).not.toBeInTheDocument());
    expect(screen.getByTestId("auth-panel")).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it("opens the online hub with a stored session and returns to login after expiry", async () => {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
    let expired = false;
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches/me/active") {
        return { body: { status: "none" } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        if (expired) return { status: 401, body: { detail: { code: "TOKEN_EXPIRED", message: "Token expired", details: {} } } };
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/auth/logout") {
        return { body: { message: "Logged out" } };
      }
      return undefined;
    });

    render(<App />);
    expect(screen.getByTestId("home-screen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Online Arena" }));
    await waitFor(() => expect(screen.getByTestId("online-hub")).toHaveTextContent("Choose your battle, Astra"));
    await waitFor(() =>
      expect(screen.getByText(/No battles yet\. Find a public match/)).toBeInTheDocument(),
    );
    const listCall = calls.find((call) => call.path === "/api/v1/matches")!;
    expect(listCall.headers.Authorization).toBe(`Bearer ${SESSION.token}`);

    // Force a 401 on the next refresh: the hub expires the session.
    expired = true;
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.getByTestId("auth-panel")).toBeInTheDocument());
    expect(screen.queryByTestId("user-chip")).not.toBeInTheDocument();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});

/* ------------------------------- LocalGame ------------------------------ */

describe("LocalGame setup", () => {
  it("starts with two balanced houses that cannot be duplicated", () => {
    const onExit = vi.fn();
    render(<LocalGame onExit={onExit} />);
    expect(screen.getByTestId("local-setup")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Local Pass & Play" })).toBeInTheDocument();
    expect(screen.getByTestId("team-count-2")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("team-count-2")).toHaveClass("segmented__item--active");

    const team0 = screen.getByTestId("team-draft-0");
    const team1 = screen.getByTestId("team-draft-1");
    expect(screen.queryByTestId("team-draft-2")).not.toBeInTheDocument();
    const select0 = within(team0).getByLabelText("House for team 1") as HTMLSelectElement;
    const select1 = within(team1).getByLabelText("House for team 2") as HTMLSelectElement;
    expect(select0.value).toBe("VALKYRIE");
    expect(select1.value).toBe("ELDERGROVE");
    expect(Array.from(select0.options).map((option) => option.value)).toEqual([
      "VALKYRIE",
      "DRAKONIS",
      "NORTHWOLF",
      "ELDERGROVE",
      "ARCANUM",
      "IRONCLAD",
    ]);
    expect(Array.from(select0.options).map((option) => option.textContent)).toEqual([
      "Valkyrie (Red)",
      "Drakonis (Blue)",
      "Northwolf (Green)",
      "Eldergrove (Yellow)",
      "Arcanum (Purple)",
      "Ironclad (Orange)",
    ]);
    expect(Array.from(select0.options).filter((option) => option.disabled).map((option) => option.value)).toEqual([
      "ELDERGROVE",
    ]);
    expect(Array.from(select1.options).filter((option) => option.disabled).map((option) => option.value)).toEqual([
      "VALKYRIE",
    ]);
    expect(team0.style.getPropertyValue("--house-colour")).toBe("#e63946");
    expect(team1.style.getPropertyValue("--house-colour")).toBe("#e0b414");

    fireEvent.click(screen.getByRole("button", { name: /Back home/ }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("reflows balanced houses when the team count changes and keeps compatible picks", () => {
    render(<LocalGame onExit={vi.fn()} />);
    fireEvent.click(screen.getByTestId("team-count-5"));
    expect(screen.getByTestId("team-count-5")).toHaveAttribute("aria-pressed", "true");
    const houses = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        (screen.getByLabelText(`House for team ${index + 1}`) as HTMLSelectElement).value,
      );
    expect(houses(5)).toEqual([
      "VALKYRIE",
      "ELDERGROVE",
      "DRAKONIS",
      "NORTHWOLF",
      "ARCANUM",
    ]);
    expect(new Set(houses(5)).size).toBe(5);
    expect(screen.queryByTestId("team-draft-5")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("team-count-3"));
    expect(houses(3)).toEqual(["VALKYRIE", "NORTHWOLF", "ARCANUM"]);
    expect(screen.queryByTestId("team-draft-3")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("team-count-6"));
    expect(houses(6)).toEqual([
      "VALKYRIE",
      "NORTHWOLF",
      "ARCANUM",
      "DRAKONIS",
      "ELDERGROVE",
      "IRONCLAD",
    ]);
    expect(new Set(houses(6)).size).toBe(6);
    // Moving back down keeps earlier compatible picks and removes extras.
    fireEvent.click(screen.getByTestId("team-count-2"));
    expect(houses(2)).toEqual(["VALKYRIE", "ELDERGROVE"]);

    // A player can choose any unused house manually, including for the first team.
    const select0 = screen.getByLabelText("House for team 1") as HTMLSelectElement;
    fireEvent.change(select0, { target: { value: "IRONCLAD" } });
    expect(houses(2)).toEqual(["IRONCLAD", "ELDERGROVE"]);
    // Switching to four teams replaces Ironclad (not in the balanced four) and rebalances.
    fireEvent.click(screen.getByTestId("team-count-4"));
    expect(houses(4)).toEqual(["VALKYRIE", "ELDERGROVE", "DRAKONIS", "ARCANUM"]);
    expect(new Set(houses(4)).size).toBe(4);
  });

  it("lets each team field one or two players with custom names", () => {
    render(<LocalGame onExit={vi.fn()} />);
    const team0 = screen.getByTestId("team-draft-0");
    const group = within(team0).getByRole("group", { name: "Players for team 1" });
    expect(within(group).getByRole("button", { name: "1" })).toHaveAttribute("aria-pressed", "true");
    expect(within(team0).queryByLabelText("Team 1 player 2 name")).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole("button", { name: "2" }));
    expect(within(group).getByRole("button", { name: "2" })).toHaveAttribute("aria-pressed", "true");
    const name1 = within(team0).getByLabelText("Team 1 player 1 name") as HTMLInputElement;
    const name2 = within(team0).getByLabelText("Team 1 player 2 name") as HTMLInputElement;
    expect(name1.placeholder).toBe("Player 1A");
    expect(name2.placeholder).toBe("Player 1B");
    fireEvent.change(name1, { target: { value: "Astra" } });
    fireEvent.change(name2, { target: { value: "Boreas" } });
    expect(name1.value).toBe("Astra");
    expect(name2.value).toBe("Boreas");

    // The friendly-fire toggle is a plain checkbox documented inline.
    const friendly = screen.getByRole("checkbox", { name: /Enable Friendly Fire/i }) as HTMLInputElement;
    expect(friendly.checked).toBe(false);
    expect(screen.getByText(/captures your own teammate/)).toBeInTheDocument();
    fireEvent.click(friendly);
    expect(friendly.checked).toBe(true);

    fireEvent.click(screen.getByTestId("start-local"));
    expect(screen.getByTestId("game-screen")).toBeInTheDocument();
    expect(screen.getByText("Friendly Fire", { selector: ".chip" })).toBeInTheDocument();
    // Both teammates share the house and appear together in the standings.
    fireEvent.click(screen.getByTestId("houses-toggle"));
    const row = screen.getAllByTestId("standing-row")[0];
    expect(row).toHaveTextContent("Valkyrie");
    expect(row).toHaveTextContent("Astra · Boreas");
    expect(row.querySelector(".badge--gold")?.textContent).toBe("turn");
    // Seat order is seeded at creation: either teammate may be called first.
    expect(screen.getByText(/(Astra|Boreas)'s turn/, { selector: "p.eyebrow" })).toBeInTheDocument();
  });

  it("rejects duplicate houses even if the disabled option is chosen programmatically", () => {
    render(<LocalGame onExit={vi.fn()} />);
    const select0 = screen.getByLabelText("House for team 1") as HTMLSelectElement;
    fireEvent.change(select0, { target: { value: "ELDERGROVE" } });
    expect(select0.value).toBe("ELDERGROVE");
    fireEvent.click(screen.getByTestId("start-local"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Each team must control a different house. Pick distinct houses to begin.",
    );
    expect(screen.getByTestId("local-setup")).toBeInTheDocument();
    expect(screen.queryByTestId("game-screen")).not.toBeInTheDocument();

    fireEvent.change(select0, { target: { value: "VALKYRIE" } });
    fireEvent.click(screen.getByTestId("start-local"));
    expect(screen.getByTestId("game-screen")).toBeInTheDocument();
  });
});

describe("LocalGame battle flow", () => {
  it("plays a deterministic seeded hot-seat sequence: roll 6, exit base, bonus roll, advance, pass turn", async () => {
    const seed = seedForRolls([6, 2, 1]);
    vi.spyOn(Math, "random").mockReturnValue((seed + 0.25) / 1_000_000_000);
    render(<LocalGame onExit={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Team 1 player 1 name"), { target: { value: "Astra" } });
    fireEvent.click(screen.getByTestId("start-local"));

    expect(screen.getByTestId("game-screen")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Local Pass & Play" })).toBeInTheDocument();
    expect(screen.getByText("Pass & Play", { selector: ".chip" })).toBeInTheDocument();
    expect(screen.getByText("Astra's turn")).toBeInTheDocument();
    expect(screen.queryByText(/Hot-seat pass & play/)).not.toBeInTheDocument();
    expect(screen.getByText("Astra, take the device and roll.")).toBeInTheDocument();
    // House and team names match in local play, so avoid repeating the name.
    const turnHeading = document.querySelector(".turn-card h3");
    expect(turnHeading).toHaveTextContent(/^Valkyrie$/);
    expect(turnHeading?.textContent).not.toContain("·");
    // Offline hot-seat battles never expose online-only danger controls.
    expect(screen.queryByRole("button", { name: "Abandon my team" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End battle (host)" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("connection-status")).not.toBeInTheDocument();
    expect(screen.queryByTestId("result-card")).not.toBeInTheDocument();

    // First roll: a six offers four base exits.
    fireEvent.click(screen.getByTestId("roll-button"));
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "6");
    const exits = screen.getAllByTestId("move-option");
    expect(exits).toHaveLength(4);
    expect(exits.every((option) => option.getAttribute("data-route") === "BASE_EXIT")).toBe(true);
    expect(exits[0]).toHaveTextContent("Token 1");
    expect(exits[0]).toHaveTextContent("Leave base");

    // Move token 1 out; the six earns a bonus roll for the same player.
    fireEvent.click(exits[0]);
    const token0 = () =>
      screen
        .getAllByTestId("token")
        .find((token) => token.getAttribute("data-token-id") === "team_1:token:0")!;
    expect(token0()).toHaveAttribute("data-token-state", "MAIN_TRACK");
    expect(token0()).toHaveAttribute("data-cell", "0");
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(screen.getByText("Bonus roll earned — same player rolls again.")).toBeInTheDocument();
    expect(screen.getByText("Bonus roll ready")).toBeInTheDocument();
    expect(screen.getByTestId("roll-button")).toHaveTextContent("Roll bonus die");
    expect(screen.getByTestId("roll-button")).toBeEnabled();
    expect(screen.getByText("Astra's turn")).toBeInTheDocument();

    // Bonus roll: a two has exactly one legal move, so it advances automatically.
    fireEvent.click(screen.getByTestId("roll-button"));
    await waitFor(() => {
      expect(token0()).toHaveAttribute("data-token-state", "MAIN_TRACK");
      expect(token0()).toHaveAttribute("data-cell", "2");
    });
    expect(screen.queryByTestId("move-list")).not.toBeInTheDocument();

    // No bonus on a plain move: the interleaved schedule passes to house two.
    expect(screen.getByText("Player 2's turn")).toBeInTheDocument();
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "");
    expect(screen.getByTestId("roll-button")).toHaveTextContent("Roll dice");
    fireEvent.click(screen.getByTestId("log-toggle"));
    const log = screen.getByTestId("event-log");
    expect(log).toHaveTextContent("Player 2 is called to the dice (round 1).");
    expect(log).toHaveTextContent("Player 2's turn — round 1.");
    expect(log).toHaveTextContent("Astra rolled a 6.");
    expect(log).toHaveTextContent("Astra rolled a bonus 2.");
    expect(log).toHaveTextContent("Valkyrie advances a token from cell 0 to cell 2.");
    expect(within(log).getAllByRole("listitem")[0]).toHaveTextContent("Player 2's turn — round 1.");

    // Third roll: a one lets house two release a token too.
    fireEvent.click(screen.getByTestId("roll-button"));
    expect(screen.getByTestId("dice")).toHaveAttribute("data-value", "1");
    const whiteExits = screen.getAllByTestId("move-option");
    expect(whiteExits).toHaveLength(4);
    expect(
      whiteExits.every((option) => option.getAttribute("data-token-id")?.startsWith("team_2:token:")),
    ).toBe(true);
    fireEvent.click(whiteExits[1]);
    const tokenB = screen
      .getAllByTestId("token")
      .find((token) => token.getAttribute("data-token-id") === "team_2:token:1")!;
    expect(tokenB).toHaveAttribute("data-token-state", "MAIN_TRACK");
    expect(tokenB).toHaveAttribute("data-cell", "30");

    // Leaving the arena discards the battle and returns to setup.
    fireEvent.click(screen.getByRole("button", { name: /Leave arena/ }));
    expect(screen.getByTestId("local-setup")).toBeInTheDocument();
    expect(screen.queryByTestId("game-screen")).not.toBeInTheDocument();
  });

  it("skips the current turn on demand and hands the dice to the next house", () => {
    render(<LocalGame onExit={vi.fn()} />);
    fireEvent.click(screen.getByTestId("start-local"));
    expect(screen.getByText("Player 1's turn")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("skip-button"));
    expect(screen.getByText("Player 2's turn")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("log-toggle"));
    const log = screen.getByTestId("event-log");
    expect(log).toHaveTextContent("Player 1's turn was skipped (turn passed).");
  });
});
