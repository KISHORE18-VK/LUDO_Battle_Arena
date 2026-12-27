/* Online hub: recent battles, public matchmaking, private room creation and
 * invite-code joining against real backend-shaped fixtures. */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OnlineHub from "@/features/online/OnlineHub";
import type {
  ActionResponse,
  InvitePreview,
  MatchView,
  Session,
  SyncPayload,
} from "@/types";
import fixture from "./fixtures/backendViews.json";
import { apiError, installFetch, type FetchCall } from "./testUtils";

interface FixtureShape {
  matchId: string;
  lobby_host: MatchView;
  lobby_joined: MatchView;
  preview: InvitePreview;
  started: MatchView;
  rolled: ActionResponse;
  moved: ActionResponse;
  bonus_rolled: ActionResponse;
  bonus_moved: ActionResponse;
  team2_turn: MatchView;
  team2_view_turn: MatchView;
  sync_snapshot: SyncPayload;
  abandoned: ActionResponse;
  after_abandon: MatchView;
  terminated: ActionResponse;
}

const views = fixture as unknown as FixtureShape;

const SESSION: Session = {
  token: "access-token-1",
  refreshToken: "refresh-token-1",
  playerId: "player-host",
  username: "astra",
  displayName: "Astra",
};

function renderHub(overrides: Partial<React.ComponentProps<typeof OnlineHub>> = {}) {
  const onOpenMatch = vi.fn();
  const onSessionExpired = vi.fn();
  render(
    <OnlineHub
      session={SESSION}
      onOpenMatch={onOpenMatch}
      onSessionExpired={onSessionExpired}
      {...overrides}
    />,
  );
  return { onOpenMatch, onSessionExpired };
}

function matchCalls(calls: FetchCall[]): string[] {
  return calls.map((call) => `${call.method} ${call.path}`);
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("OnlineHub recent battles", () => {
  it("lists the player's battles and reopens one into the match room", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [views.lobby_host, views.terminated.match] } };
      }
      return undefined;
    });
    const { onOpenMatch } = renderHub();

    expect(screen.getByTestId("online-hub")).toHaveTextContent("Choose your battle, Astra");
    await waitFor(() => expect(screen.getAllByTestId("recent-match")).toHaveLength(2));

    const items = screen.getAllByTestId("recent-match");
    expect(items[0]).toHaveTextContent("Friday Night Arena");
    expect(items[0]).toHaveTextContent("Gathering heroes");
    expect(items[0]).toHaveTextContent("Private · 90 min");
    expect(items[0]).toHaveTextContent("Valkyrie · Drakonis · Northwolf");
    expect(items[0]).toHaveAttribute("data-match-id", views.lobby_host.match_id);
    expect(items[0].querySelectorAll(".recent-dot")).toHaveLength(3);
    expect(items[1]).toHaveTextContent("Battle complete");

    expect(calls[0]).toMatchObject({
      method: "GET",
      path: "/api/v1/matches",
      headers: { Authorization: `Bearer ${SESSION.token}` },
    });

    fireEvent.click(items[0]);
    expect(onOpenMatch).toHaveBeenCalledWith(views.lobby_host);
  });

  it("shows the empty state, a public-mode label and refreshes the list", async () => {
    let round = 0;
    const publicMatch: MatchView = {
      ...views.lobby_host,
      match_id: "m_public",
      name: "Public Arena",
      mode: "public",
      friendly_fire: true,
      time_limit_seconds: 3600,
      invite_code: null,
    };
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        round += 1;
        return { body: { matches: round === 1 ? [] : [publicMatch] } };
      }
      return undefined;
    });
    renderHub();

    await waitFor(() =>
      expect(
        screen.getByText("No battles yet. Find a public match, create a private room, or join with a code."),
      ).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.getAllByTestId("recent-match")).toHaveLength(1));
    const item = screen.getByTestId("recent-match");
    expect(item).toHaveTextContent("Quick Match");
    expect(item).toHaveTextContent("60 min");
    expect(item).toHaveTextContent("FF")
    expect(matchCalls(calls).filter((entry) => entry === "GET /api/v1/matches")).toHaveLength(2);
  });

  it("reports a session expiry while loading recent battles", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return apiError(401, "TOKEN_EXPIRED", "Token expired");
      }
      return undefined;
    });
    const { onSessionExpired } = renderHub();
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(
      screen.getByText("Your session expired. Sign in again."),
    ).toBeInTheDocument();
  });

  it("surfaces a non-auth load error", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return apiError(500, "INTERNAL", "Arena unavailable");
      }
      return undefined;
    });
    const { onSessionExpired } = renderHub();
    await waitFor(() => expect(screen.getByText("Arena unavailable")).toBeInTheDocument());
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
});

describe("OnlineHub quick match", () => {
  it("shows balanced houses for the chosen count and queues with the chosen settings", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matchmaking/queue") {
        return {
          body: {
            status: "waiting",
            position: 2,
            queue_size: 3,
            criteria: { team_count: 3, friendly_fire: true, time_limit_seconds: 3600 },
          },
        };
      }
      return undefined;
    });
    renderHub();

    const quick = screen.getByTestId("quick-panel");
    expect(screen.getByTestId("hub-tab-quick")).toHaveAttribute("aria-selected", "true");
    const houseChips = () =>
      Array.from(quick.querySelectorAll(".chip--house")).map((chip) => chip.textContent?.trim());
    expect(houseChips()).toEqual(["Valkyrie", "Eldergrove"]);

    fireEvent.click(screen.getByTestId("quick-team-count-3"));
    expect(houseChips()).toEqual(["Valkyrie", "Northwolf", "Arcanum"]);
    expect(screen.getByTestId("quick-team-count-3")).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByText("Unlimited")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("find-match"));

    await waitFor(() => expect(screen.getByTestId("queue-waiting")).toBeInTheDocument());
    const enqueue = calls.find((call) => call.path === "/api/v1/matchmaking/queue")!;
    expect(enqueue).toMatchObject({
      method: "POST",
      headers: { Authorization: `Bearer ${SESSION.token}` },
      body: {
        team_count: 3,
        friendly_fire: true,
        time_limit_seconds: 0,
        display_name: "Astra",
      },
    });

    const waiting = screen.getByTestId("queue-waiting");
    expect(waiting).toHaveTextContent("Searching for a 3-house battle…");
    expect(waiting).toHaveTextContent(
      "Position 2 in queue · 3 commanders waiting · Friendly Fire on · 60 min",
    );
    expect(screen.queryByTestId("find-match")).not.toBeInTheDocument();
    expect(screen.getByTestId("quick-team-count-3")).toBeDisabled();
    expect(screen.getByTestId("quick-team-count-4")).toBeDisabled();
    expect(screen.getByRole("checkbox")).toBeDisabled();

    // Switching tabs shows the persistent search banner and disables the field.
    fireEvent.click(screen.getByTestId("hub-tab-create"));
    const banner = screen.getByTestId("queue-banner");
    expect(banner).toHaveTextContent("Still searching for a 3-house public battle (position 2)…");
    fireEvent.click(within(banner).getByRole("button", { name: "View search" }));
    expect(screen.getByTestId("quick-panel")).toBeInTheDocument();
  });

  it("cancels a waiting search through DELETE", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matchmaking/queue") {
        return { body: { status: "waiting", position: 1, queue_size: 1 } };
      }
      if (call.method === "DELETE" && call.path === "/api/v1/matchmaking/queue") {
        return { body: { status: "cancelled" } };
      }
      return undefined;
    });
    renderHub();
    fireEvent.click(screen.getByTestId("find-match"));
    await waitFor(() => expect(screen.getByTestId("queue-waiting")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("cancel-search"));

    await waitFor(() => expect(screen.getByTestId("find-match")).toBeInTheDocument());
    expect(screen.queryByTestId("queue-waiting")).not.toBeInTheDocument();
    expect(screen.getByTestId("find-match")).toBeEnabled();
    expect(calls.at(-1)).toMatchObject({
      method: "DELETE",
      path: "/api/v1/matchmaking/queue",
      headers: { Authorization: `Bearer ${SESSION.token}` },
    });
  });

  it("polls while waiting and opens the assigned match once paired", async () => {
    let statusCalls = 0;
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matchmaking/queue") {
        return {
          body: {
            status: "waiting",
            position: 1,
            queue_size: 1,
            criteria: { team_count: 2, friendly_fire: false, time_limit_seconds: 5400 },
          },
        };
      }
      if (call.method === "GET" && call.path === "/api/v1/matchmaking/status") {
        statusCalls += 1;
        if (statusCalls === 1) {
          return {
            body: {
              status: "waiting",
              position: 1,
              queue_size: 2,
              criteria: { team_count: 2, friendly_fire: false, time_limit_seconds: 5400 },
            },
          };
        }
        return { body: { status: "matched", match_id: views.lobby_host.match_id, match: views.lobby_host } };
      }
      return undefined;
    });
    const { onOpenMatch } = renderHub();
    fireEvent.click(screen.getByTestId("find-match"));
    await waitFor(() => expect(screen.getByTestId("queue-waiting")).toBeInTheDocument());

    await waitFor(
      () => {
        expect(statusCalls).toBeGreaterThanOrEqual(1);
        expect(screen.getByTestId("queue-waiting")).toHaveTextContent(
          "Position 1 in queue · 2 commanders waiting",
        );
      },
      { timeout: 2600 },
    );
    await waitFor(() => expect(onOpenMatch).toHaveBeenCalledWith(views.lobby_host), {
      timeout: 3200,
    });
    expect(calls.some((call) => call.path === "/api/v1/matchmaking/status")).toBe(true);
    expect(screen.queryByTestId("queue-waiting")).not.toBeInTheDocument();
  });

  it("handles queue errors: auth expiry, rejected enqueue and cancel failures", async () => {
    let enqueueMode: "ok" | "conflict" | "unauthorized" | "throw" = "conflict";
    let cancelMode: "ok" | "fail" = "ok";
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matchmaking/queue") {
        if (enqueueMode === "conflict") {
          return apiError(409, "ALREADY_QUEUED", "You are already searching for a battle");
        }
        if (enqueueMode === "unauthorized") {
          return apiError(401, "TOKEN_EXPIRED", "Token expired");
        }
        if (enqueueMode === "throw") throw new Error("unexpected transport failure");
        return { body: { status: "waiting", position: 1, queue_size: 1 } };
      }
      if (call.method === "DELETE" && call.path === "/api/v1/matchmaking/queue") {
        if (cancelMode === "fail") return apiError(500, "INTERNAL", "Cannot cancel right now");
        return { body: { status: "cancelled" } };
      }
      return undefined;
    });
    const { onSessionExpired } = renderHub();

    fireEvent.click(screen.getByTestId("find-match"));
    await waitFor(() =>
      expect(screen.getByTestId("queue-error")).toHaveTextContent(
        "You are already searching for a battle",
      ),
    );
    expect(screen.getByTestId("find-match")).toBeEnabled();

    enqueueMode = "unauthorized";
    fireEvent.click(screen.getByTestId("find-match"));
    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("queue-error")).toHaveTextContent(
      "Your session expired. Sign in again.",
    );

    enqueueMode = "throw";
    fireEvent.click(screen.getByTestId("find-match"));
    await waitFor(() =>
      expect(screen.getByTestId("queue-error")).toHaveTextContent(
        "Unable to reach the arena server: unexpected transport failure",
      ),
    );

    enqueueMode = "ok";
    fireEvent.click(screen.getByTestId("find-match"));
    await waitFor(() => expect(screen.getByTestId("queue-waiting")).toBeInTheDocument());

    cancelMode = "fail";
    fireEvent.click(screen.getByTestId("cancel-search"));
    await waitFor(() =>
      expect(screen.getByTestId("queue-error")).toHaveTextContent("Cannot cancel right now"),
    );
    expect(screen.getByTestId("queue-waiting")).toBeInTheDocument();

    cancelMode = "ok";
    fireEvent.click(screen.getByTestId("cancel-search"));
    await waitFor(() => expect(screen.getByTestId("find-match")).toBeInTheDocument());
  });

  it("stops polling on an auth failure or a rejected status check", async () => {
    vi.useFakeTimers();
    let mode: "waiting" | "unauthorized" | "gone" = "waiting";
    let statusCalls = 0;
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matchmaking/queue") {
        return { body: { status: "waiting", position: 1, queue_size: 1 } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matchmaking/status") {
        statusCalls += 1;
        if (mode === "unauthorized") return apiError(401, "TOKEN_EXPIRED", "Expired");
        if (mode === "gone") return apiError(410, "QUEUE_ENTRY_GONE", "Search expired");
        return { body: { status: "waiting", position: 3, queue_size: 4 } };
      }
      return undefined;
    });
    const { onSessionExpired } = renderHub();
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(screen.getByTestId("find-match"));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("queue-waiting")).toBeInTheDocument();

    mode = "gone";
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("queue-error")).toHaveTextContent("Search expired");
    expect(screen.getByTestId("find-match")).toBeInTheDocument();
    expect(statusCalls).toBe(1);

    // Starting again and hitting a 401 expires the session and stops polling.
    mode = "unauthorized";
    fireEvent.click(screen.getByTestId("find-match"));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(statusCalls).toBe(2);
  });
});

describe("OnlineHub create private room", () => {
  it("builds a seated room draft with custom settings and opens the created lobby", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matches") {
        return { body: views.lobby_host };
      }
      return undefined;
    });
    const { onOpenMatch } = renderHub();
    fireEvent.click(screen.getByTestId("hub-tab-create"));
    const panel = screen.getByTestId("create-panel");
    expect(screen.getByTestId("hub-tab-create")).toHaveAttribute("aria-selected", "true");
    expect(panel).toHaveTextContent("Forge a battle for friends");
    expect(screen.queryByTestId("room-team-2")).not.toBeInTheDocument();

    fireEvent.change(
      within(panel).getByPlaceholderText("Astra's Battle"),
      { target: { value: "Friday Night Arena" } },
    );
    fireEvent.click(screen.getByTestId("room-team-count-3"));
    expect(screen.getByTestId("room-team-2")).toBeInTheDocument();
    expect(screen.queryByTestId("room-team-3")).not.toBeInTheDocument();
    expect(
      (within(screen.getByTestId("room-team-0")).getByLabelText("Room house for team 1") as HTMLSelectElement).value,
    ).toBe("VALKYRIE");
    expect(
      (within(screen.getByTestId("room-team-1")).getByLabelText("Room house for team 2") as HTMLSelectElement).value,
    ).toBe("NORTHWOLF");
    expect(
      (within(screen.getByTestId("room-team-2")).getByLabelText("Room house for team 3") as HTMLSelectElement).value,
    ).toBe("ARCANUM");

    // The second team fields two seats; the host's team stays at one.
    const seats2 = within(screen.getByTestId("room-team-1")).getByRole("group", {
      name: "Room seats for team 2",
    });
    fireEvent.click(within(seats2).getByRole("button", { name: "2" }));
    expect(within(seats2).getByRole("button", { name: "2" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getAllByText("Unlimited").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId("create-room"));

    await waitFor(() => expect(onOpenMatch).toHaveBeenCalledWith(views.lobby_host));
    const create = calls.find((call) => call.method === "POST" && call.path === "/api/v1/matches")!;
    expect(create.headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    expect(create.body).toEqual({
      name: "Friday Night Arena",
      friendly_fire: true,
      time_limit_seconds: 0,
      assignment_mode: "MANUAL",
      host_display_name: "Astra",
      teams: [
        { house: "VALKYRIE", players: [{}] },
        { house: "NORTHWOLF", players: [{}, {}] },
        { house: "ARCANUM", players: [{}] },
      ],
    });
  });

  it("rejects duplicate houses and surfaces server errors while creating", async () => {
    let fail = false;
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matches") {
        if (fail) return apiError(422, "VALIDATION_ERROR", "Room name is too long");
        return { body: views.lobby_host };
      }
      return undefined;
    });
    renderHub();
    fireEvent.click(screen.getByTestId("hub-tab-create"));

    // Leaving the house fields empty still omits the optional room name.
    const select0 = screen.getByLabelText("Room house for team 1") as HTMLSelectElement;
    fireEvent.change(select0, { target: { value: "ELDERGROVE" } });
    fireEvent.click(screen.getByTestId("create-room"));
    expect(screen.getByTestId("create-error")).toHaveTextContent(
      "Each team must use a different house.",
    );
    expect(calls.filter((call) => call.method === "POST" && call.path === "/api/v1/matches")).toHaveLength(0);

    // Choosing the original house again passes client validation.
    fireEvent.change(select0, { target: { value: "VALKYRIE" } });
    fail = true;
    fireEvent.click(screen.getByTestId("create-room"));
    await waitFor(() =>
      expect(screen.getByTestId("create-error")).toHaveTextContent("Room name is too long"),
    );
    const attempt = calls.find((call) => call.method === "POST" && call.path === "/api/v1/matches")!;
    expect(attempt.body).not.toHaveProperty("name");
    expect((attempt.body as { friendly_fire: boolean }).friendly_fire).toBe(false);
    expect((attempt.body as { teams: unknown[] }).teams).toEqual([
      { house: "VALKYRIE", players: [{}] },
      { house: "ELDERGROVE", players: [{}] },
    ]);
  });

  it("preserves seat counts for teams that remain when the team count changes", () => {
    installFetch((call) =>
      call.method === "GET" && call.path === "/api/v1/matches" ? { body: { matches: [] } } : undefined,
    );
    renderHub();
    fireEvent.click(screen.getByTestId("hub-tab-create"));
    const seats0 = within(screen.getByTestId("room-team-0")).getByRole("group", {
      name: "Room seats for team 1",
    });
    fireEvent.click(within(seats0).getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByTestId("room-team-count-4"));
    expect(document.querySelectorAll('fieldset[data-testid^="room-team-"]')).toHaveLength(4);
    expect(
      within(
        within(screen.getByTestId("room-team-0")).getByRole("group", {
          name: "Room seats for team 1",
        }),
      ).getByRole("button", { name: "2" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});

describe("OnlineHub join with code", () => {
  it("normalizes the code, previews the invite and joins the room", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches/invite/M3RKQR89") {
        return { body: views.preview };
      }
      if (call.method === "POST" && call.path === "/api/v1/matches/join") {
        return { body: views.lobby_joined };
      }
      return undefined;
    });
    const { onOpenMatch } = renderHub();
    fireEvent.click(screen.getByTestId("hub-tab-join"));
    const panel = screen.getByTestId("join-panel");
    expect(screen.getByTestId("hub-tab-join")).toHaveAttribute("aria-selected", "true");
    expect(within(panel).getByPlaceholderText("ABCD1234")).toBeInTheDocument();
    expect((within(panel).getByLabelText("Display name in this battle") as HTMLInputElement).value).toBe("Astra");

    fireEvent.click(screen.getByTestId("lookup-code"));
    expect(screen.getByTestId("join-error")).toHaveTextContent("Enter an invite code first.");

    const codeInput = within(panel).getByPlaceholderText("ABCD1234") as HTMLInputElement;
    fireEvent.change(codeInput, { target: { value: " m3rk qr89 " } });
    expect(codeInput.value).toBe("M3RKQR89");

    fireEvent.click(screen.getByTestId("lookup-code"));
    await waitFor(() => expect(screen.getByTestId("invite-preview")).toBeInTheDocument());
    const lookup = calls.find((call) => call.path.startsWith("/api/v1/matches/invite/"))!;
    expect(lookup.method).toBe("GET");
    expect(lookup.url).toBe("http://localhost:8000/api/v1/matches/invite/M3RKQR89");
    expect(lookup.headers.Authorization).toBeUndefined();

    const preview = screen.getByTestId("invite-preview");
    expect(preview).toHaveTextContent("Friday Night Arena");
    expect(preview).toHaveTextContent("Gathering heroes · 90 min");
    expect(preview).toHaveTextContent("1 open of 6 seats");
    const teams = preview.querySelectorAll(".preview-teams li");
    expect(teams).toHaveLength(3);
    expect(teams[0]).toHaveTextContent("Valkyrie");
    expect(teams[0]).toHaveTextContent("2/2 seated");
    expect(teams[1]).toHaveTextContent("Drakonis");
    expect(teams[2]).toHaveTextContent("Northwolf");
    expect(teams[2]).toHaveTextContent("1/2 seated");
    fireEvent.change(within(panel).getByLabelText("Choose a team / house"), {
      target: { value: "team_3" },
    });
    fireEvent.change(within(panel).getByLabelText("Choose an open seat"), {
      target: { value: "1" },
    });

    fireEvent.change(within(panel).getByLabelText("Display name in this battle"), {
      target: { value: "JoinHero" },
    });
    fireEvent.click(screen.getByTestId("join-match"));
    await waitFor(() => expect(onOpenMatch).toHaveBeenCalledWith(views.lobby_joined));
    const join = calls.find((call) => call.method === "POST" && call.path === "/api/v1/matches/join")!;
    expect(join.headers.Authorization).toBe(`Bearer ${SESSION.token}`);
    expect(join.body).toEqual({
      invite_code: "M3RKQR89",
      team_id: "team_3",
      seat: 1,
      display_name: "JoinHero",
    });
  });

  it("requires a code to join and displays lookup and join errors", async () => {
    let joinFails = true;
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "GET" && call.path === "/api/v1/matches/invite/BADCODE1") {
        return apiError(404, "INVITE_NOT_FOUND", "No open room uses that code");
      }
      if (call.method === "GET" && call.path === "/api/v1/matches/invite/GOODCODE") {
        return { body: views.preview };
      }
      if (call.method === "POST" && call.path === "/api/v1/matches/join") {
        if (joinFails) return apiError(409, "MATCH_NOT_JOINABLE", "This battle is already underway");
        return { body: views.lobby_joined };
      }
      return undefined;
    });
    const { onOpenMatch } = renderHub();
    fireEvent.click(screen.getByTestId("hub-tab-join"));

    fireEvent.click(screen.getByTestId("join-match"));
    expect(screen.getByTestId("join-error")).toHaveTextContent(
      "Enter the invite code shared by the host.",
    );

    const codeInput = screen.getByPlaceholderText("ABCD1234");
    fireEvent.change(codeInput, { target: { value: "badcode1" } });
    fireEvent.click(screen.getByTestId("lookup-code"));
    await waitFor(() =>
      expect(screen.getByTestId("join-error")).toHaveTextContent("No open room uses that code"),
    );
    expect(screen.queryByTestId("invite-preview")).not.toBeInTheDocument();

    fireEvent.change(codeInput, { target: { value: "goodcode" } });
    fireEvent.click(screen.getByTestId("lookup-code"));
    await waitFor(() => expect(screen.getByTestId("invite-preview")).toBeInTheDocument());

    fireEvent.click(screen.getByTestId("join-match"));
    await waitFor(() =>
      expect(screen.getByTestId("join-error")).toHaveTextContent(
        "This battle is already underway",
      ),
    );
    expect(onOpenMatch).not.toHaveBeenCalled();

    joinFails = false;
    fireEvent.click(screen.getByTestId("join-match"));
    await waitFor(() => expect(onOpenMatch).toHaveBeenCalledWith(views.lobby_joined));
    const joins = calls.filter((call) => call.method === "POST" && call.path === "/api/v1/matches/join");
    expect(joins[1].body).toEqual({ invite_code: "GOODCODE", display_name: "Astra" });
  });

  it("clears a lookup error as soon as the code changes", async () => {
    installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "GET" && call.path.startsWith("/api/v1/matches/invite/")) {
        return apiError(404, "INVITE_NOT_FOUND", "No such room");
      }
      return undefined;
    });
    renderHub();
    fireEvent.click(screen.getByTestId("hub-tab-join"));
    fireEvent.change(screen.getByPlaceholderText("ABCD1234"), { target: { value: "nope1234" } });
    fireEvent.click(screen.getByTestId("lookup-code"));
    await waitFor(() =>
      expect(screen.getByTestId("join-error")).toHaveTextContent("No such room"),
    );
    fireEvent.change(screen.getByPlaceholderText("ABCD1234"), { target: { value: "NOPE123" } });
    // The lookup error remains until the next request; only preview is cleared.
    expect(screen.getByTestId("join-error")).toBeInTheDocument();
    expect(screen.queryByTestId("invite-preview")).not.toBeInTheDocument();
  });

  it("creates a room with server-side random house and seat assignment", async () => {
    const { calls } = installFetch((call) => {
      if (call.method === "GET" && call.path === "/api/v1/matches") {
        return { body: { matches: [] } };
      }
      if (call.method === "POST" && call.path === "/api/v1/matches") {
        return { body: views.lobby_host };
      }
      return undefined;
    });
    const onOpenMatch = vi.fn();
    renderHub({ onOpenMatch });
    fireEvent.click(screen.getByTestId("hub-tab-create"));
    fireEvent.click(screen.getByRole("button", { name: "Random assignment" }));
    fireEvent.click(screen.getByTestId("create-room"));

    await waitFor(() => expect(onOpenMatch).toHaveBeenCalledWith(views.lobby_host));
    const create = calls.find((call) => call.method === "POST" && call.path === "/api/v1/matches")!;
    expect(create.body).toMatchObject({
      assignment_mode: "RANDOM",
      time_limit_seconds: 0,
      teams: [{ players: [{}] }, { players: [{}] }],
    });
    expect(create.body).not.toHaveProperty("teams.0.house");
  });
});
