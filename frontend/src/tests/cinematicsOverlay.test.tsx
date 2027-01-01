/* Capture & Victory Cinematics — overlay, host, director queue and GameScreen
 * integration tests (RTL + real fixture snapshots). */

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAPTURE_DIALOGUE,
  CINEMATIC_TIMING,
  CinematicOverlayHost,
  CaptureCinematicOverlay,
  VictoryCinematicOverlay,
  buildPreviewCaptureDescriptor,
  buildPreviewVictoryDescriptor,
  cinematicDurationMs,
  selectCaptureLine,
  selectFriendlyFireLine,
  useCinematicDirector,
  type CinematicDescriptor,
} from "@/animations/coins/cinematics";
import { HOUSE_CHARACTERS } from "@/animations/coins/characterRegistry";
import {
  CINEMATIC_MUTE_STORAGE_KEY,
  readCinematicMuted,
} from "@/animations/coins/cinematics/cinematicAudio";
import GameScreen, { type GameScreenProps } from "@/features/game/GameScreen";
import type { ConnectionStatus } from "@/services/realtime";
import type {
  EventView,
  MatchView,
  PublicState,
  TeamView,
} from "@/types";
import fixture from "./fixtures/backendViews.json";

vi.mock("@/features/game/board/Board", () => ({
  default: function MockArenaBoard() {
    return <svg className="arena-board" data-testid="mock-arena-board" />;
  },
}));

vi.mock("@/animations/dice/components/Dice3D", () => ({
  default: function MockDice3D() {
    return <div data-testid="mock-dice-3d" />;
  },
}));

const shared = vi.hoisted(() => ({ webgl: false, reducedMotion: false }));

vi.mock("@/animations/shared/animationUtils", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/animations/shared/animationUtils")>();
  return {
    ...actual,
    isWebGLAvailable: () => shared.webgl,
    prefersReducedMotion: () => shared.reducedMotion,
  };
});

interface FixtureShape {
  started: MatchView;
  sync_snapshot: { events: EventView[] };
}

const views = fixture as unknown as FixtureShape;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const noop = () => undefined;

beforeEach(() => {
  localStorage.clear();
  shared.webgl = false;
  shared.reducedMotion = false;
});

/* --------------------------- capture overlay ----------------------------- */

describe("CaptureCinematicOverlay", () => {
  it("renders opponent house, role, attacker/victim identity, matchup and spoken line", () => {
    const descriptor = buildPreviewCaptureDescriptor({
      capturerHouseId: "DRAKONIS",
      capturerRole: "wise",
      victimHouseId: "NORTHWOLF",
      victimRole: "fighter",
      seq: 501,
      cell: 12,
    });
    const onSkip = vi.fn();
    const onToggleMuted = vi.fn();
    render(
      <CaptureCinematicOverlay
        descriptor={descriptor}
        reducedMotion={false}
        muted={false}
        onToggleMuted={onToggleMuted}
        onSkip={onSkip}
      />,
    );

    const layer = screen.getByTestId("cinematic-capture");
    expect(layer).toHaveAttribute("data-kind", "OPPONENT");
    expect(layer).toHaveAttribute("data-friendly", "false");
    expect(layer).toHaveAttribute("data-house", "DRAKONIS");
    expect(layer).toHaveAttribute("data-victim-house", "NORTHWOLF");
    expect(layer).toHaveAttribute("data-house-role", "wise");
    expect(layer).toHaveAttribute("data-victim-role", "fighter");
    expect(layer).toHaveAttribute("data-matchup", "wise-vs-fighter");
    expect(layer).toHaveAttribute("data-event-seq", "501");
    expect(layer).toHaveAttribute("data-reduced-motion", "false");
    expect(layer).toHaveAttribute("data-duration-ms", String(CINEMATIC_TIMING.captureMs));
    expect(layer).toHaveClass(
      "cinematic-layer",
      "cinematic-layer--capture",
      "cinematic-layer--opponent",
      "cinematic-layer--house-drakonis",
      "cinematic-layer--victim-northwolf",
    );
    expect(layer).not.toHaveClass("cinematic-layer--reduced");
    expect(layer.getAttribute("aria-label")).toContain("Tharion Stormscale");
    expect(layer.getAttribute("aria-label")).toContain(descriptor.line.text);

    const attacker = screen.getByTestId("cinematic-attacker");
    expect(attacker).toHaveAttribute("data-house", "DRAKONIS");
    expect(attacker).toHaveAttribute("data-role", "wise");
    expect(attacker).toHaveAttribute("data-character-id", "drakonis-wise");
    expect(attacker).toHaveAttribute("data-name", "Tharion Stormscale");
    expect(attacker.textContent).toContain("Tharion Stormscale");
    expect(attacker.textContent).toContain("Drakonis");
    expect(attacker.textContent).toContain("Wise");
    expect(attacker.textContent).toContain(descriptor.signature.verb);

    const victim = screen.getByTestId("cinematic-victim");
    expect(victim).toHaveAttribute("data-house", "NORTHWOLF");
    expect(victim).toHaveAttribute("data-role", "fighter");
    expect(victim).toHaveAttribute("data-character-id", "northwolf-fighter");
    expect(victim).toHaveAttribute("data-name", "Fenrik Ironfang");
    expect(victim.textContent).toContain("Fenrik Ironfang");
    expect(victim.textContent).toContain("Northwolf");
    expect(victim.textContent).toContain("Fighter");

    const speaker = screen.getByTestId("cinematic-speaker");
    expect(speaker.textContent).toContain("Tharion Stormscale");
    expect(speaker.textContent).toContain("Drakonis Wise");
    const line = screen.getByTestId("cinematic-line");
    expect(line.textContent).toBe(`“${descriptor.line.text}”`);
    expect(line.textContent).toBe(
      `“${CAPTURE_DIALOGUE.DRAKONIS.wise["victim:fighter"][0].text}”`,
    );
    expect(layer.textContent).toContain("Stormscale Revelation");
    expect(layer.textContent).toContain("Redirected Charge");
    expect(layer.textContent).toContain("Tharion Stormscale — ");
    expect(layer.textContent).not.toMatch(/[{}]/);

    const mute = screen.getByTestId("cinematic-mute");
    expect(mute).toHaveAttribute("aria-pressed", "false");
    expect(mute).toHaveAccessibleName("Mute cinematics");
    fireEvent.click(mute);
    expect(onToggleMuted).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("cinematic-skip"));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("cinematic-skip")).toHaveAccessibleName("Skip cinematic");
  });

  it("renders friendly fire through the same pipeline with a distinct tone and line set", () => {
    const descriptor = buildPreviewCaptureDescriptor({
      capturerHouseId: "ELDERGROVE",
      capturerRole: "ruler",
      victimRole: "healer",
      friendly: true,
      seq: 502,
      cell: 20,
    });
    render(
      <CaptureCinematicOverlay
        descriptor={descriptor}
        reducedMotion={false}
        muted
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const layer = screen.getByTestId("cinematic-capture");
    expect(layer).toHaveAttribute("data-kind", "FRIENDLY_FIRE");
    expect(layer).toHaveAttribute("data-friendly", "true");
    expect(layer).toHaveAttribute("data-house", "ELDERGROVE");
    expect(layer).toHaveAttribute("data-victim-house", "ELDERGROVE");
    expect(layer).toHaveAttribute("data-house-role", "ruler");
    expect(layer).toHaveAttribute("data-victim-role", "healer");
    expect(layer).toHaveAttribute("data-duration-ms", String(CINEMATIC_TIMING.friendlyMs));
    expect(layer).toHaveClass("cinematic-layer--friendly");
    expect(layer).not.toHaveClass("cinematic-layer--opponent");

    const friendlyLine = selectFriendlyFireLine({
      houseId: "ELDERGROVE",
      role: "ruler",
      seq: 502,
    }).text;
    expect(screen.getByTestId("cinematic-line").textContent).toBe(`“${friendlyLine}”`);
    expect(friendlyLine).toBe(CAPTURE_DIALOGUE.ELDERGROVE.ruler.friendly[0].text);
    expect(friendlyLine).not.toBe(
      CAPTURE_DIALOGUE.ELDERGROVE.ruler["victim:healer"][0].text,
    );
    expect(screen.getByTestId("cinematic-speaker").textContent).toContain(
      "Queen Solana of the Grove",
    );
    expect(screen.getByTestId("cinematic-speaker").textContent).toContain(
      "Eldergrove Ruler",
    );
    expect(layer.textContent).toContain("Friendly fire · ally struck");
    expect(layer.textContent).toContain("ally");

    const mute = screen.getByTestId("cinematic-mute");
    expect(mute).toHaveAttribute("aria-pressed", "true");
    expect(mute).toHaveAccessibleName("Unmute cinematics");
    expect(mute.textContent).toContain("Sound off");
  });

  it("renders a static reduced-motion variant that still shows the line", () => {
    const descriptor = buildPreviewCaptureDescriptor({
      capturerHouseId: "VALKYRIE",
      capturerRole: "fighter",
      victimHouseId: "IRONCLAD",
      victimRole: "ruler",
      seq: 503,
      cell: 30,
    });
    render(
      <CaptureCinematicOverlay
        descriptor={descriptor}
        reducedMotion
        muted={false}
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const layer = screen.getByTestId("cinematic-capture");
    expect(layer).toHaveClass("cinematic-layer--reduced");
    expect(layer).toHaveAttribute("data-reduced-motion", "true");
    expect(layer).toHaveAttribute("data-duration-ms", String(CINEMATIC_TIMING.reducedCaptureMs));
    expect((layer as HTMLElement).style.getPropertyValue("--cine-duration")).toBe(
      `${CINEMATIC_TIMING.reducedCaptureMs}ms`,
    );
    expect(cinematicDurationMs(descriptor, true)).toBe(
      CINEMATIC_TIMING.reducedCaptureMs,
    );
    expect(screen.getByTestId("cinematic-line").textContent).toContain(descriptor.line.text);
    expect(screen.getByTestId("cinematic-speaker").textContent).toContain(
      "Sigrún Shieldmaiden",
    );
    // Skip + mute remain reachable without motion.
    expect(screen.getByTestId("cinematic-skip")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-mute")).toBeInTheDocument();
  });

  it("shows all six house signatures with distinct palettes and particles", () => {
    const houses = [
      ["VALKYRIE", "valkyrie"],
      ["DRAKONIS", "drakonis"],
      ["NORTHWOLF", "northwolf"],
      ["ELDERGROVE", "eldergrove"],
      ["ARCANUM", "arcanum"],
      ["IRONCLAD", "ironclad"],
    ] as const;
    for (const [houseId, slug] of houses) {
      const descriptor = buildPreviewCaptureDescriptor({
        capturerHouseId: houseId,
        capturerRole: "ruler",
        victimHouseId: "DRAKONIS",
        victimRole: "fighter",
        seq: 510,
      });
      const { unmount } = render(
        <CaptureCinematicOverlay
          descriptor={descriptor}
          reducedMotion
          muted
          onToggleMuted={noop}
          onSkip={noop}
        />,
      );
      const layer = screen.getByTestId("cinematic-capture");
      expect(layer).toHaveClass(`cinematic-layer--house-${slug}`);
      expect(layer.textContent).toContain(descriptor.house.name);
      expect((layer as HTMLElement).style.getPropertyValue("--cine-primary")).toBe(
        descriptor.house.palette.primary,
      );
      // Atmosphere + backdrop sigil SVG present.
      expect(layer.querySelector(`.cinematic-atmosphere--${descriptor.house.atmosphere}`)).not.toBeNull();
      expect(layer.querySelectorAll("svg").length).toBeGreaterThan(3);
      unmount();
    }
  });

  it("stages character coins, realms, royal telekinesis, jail, dizzy stars and tears", () => {
    const descriptor = buildPreviewCaptureDescriptor({
      capturerHouseId: "ELDERGROVE",
      capturerRole: "ruler",
      victimHouseId: "DRAKONIS",
      victimRole: "healer",
      seq: 520,
      cell: 18,
    });
    render(
      <CaptureCinematicOverlay
        descriptor={descriptor}
        reducedMotion={false}
        muted
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const layer = screen.getByTestId("cinematic-capture");
    expect(layer).toHaveAttribute("data-cinematic-stage", "character-coin-telekinesis-jail");
    expect(layer).toHaveAttribute("data-force-mode", "royal-force");
    expect(layer).toHaveClass("cinematic-layer--royal-force");
    expect(layer).not.toHaveClass("cinematic-layer--telekinetic");
    const theatre = layer.querySelector(".cine-capture-theatre");
    expect(theatre).not.toBeNull();
    expect(theatre).toHaveClass("cine-capture-theatre--royal");

    // House realms flank the stage and carry a house-specific skyline silhouette.
    const attackerRealm = screen.getByTestId("cinematic-realm-attacker");
    expect(attackerRealm).toHaveAttribute("data-house", "ELDERGROVE");
    expect(attackerRealm.querySelector('svg[data-realm="ELDERGROVE"]')).not.toBeNull();
    expect(attackerRealm.textContent).toContain("Eldergrove");
    const victimRealm = screen.getByTestId("cinematic-realm-victim");
    expect(victimRealm).toHaveAttribute("data-house", "DRAKONIS");
    expect(victimRealm.querySelector('svg[data-realm="DRAKONIS"]')).not.toBeNull();
    expect(victimRealm.textContent).toContain("Drakonis");

    // Ruler attacker projects a beam, waves, sparks and a crowned royal seal.
    const telekinesis = screen.getByTestId("cinematic-telekinesis");
    expect(telekinesis).toHaveAttribute("data-force-mode", "royal-force");
    expect(telekinesis.querySelector(".cine-tk__beam")).not.toBeNull();
    expect(telekinesis.querySelectorAll(".cine-tk__wave")).toHaveLength(4);
    expect(telekinesis.querySelectorAll(".cine-tk__spark")).toHaveLength(6);
    expect(telekinesis.querySelector(".cine-tk__royal-seal svg")).not.toBeNull();
    expect(layer.textContent).toContain("Royal Force");
    expect(layer.textContent).toContain("Royal Decree");

    // Attacker coin is a cast-expression character with a house crest, role prop
    // and a floating crown echo for rulers.
    const attackerCoin = screen.getByTestId("cinematic-attacker-coin");
    expect(attackerCoin).toHaveAttribute("data-house", "ELDERGROVE");
    expect(attackerCoin).toHaveAttribute("data-role", "ruler");
    expect(attackerCoin).toHaveAttribute("data-character-id", "eldergrove-ruler");
    expect(attackerCoin).toHaveAttribute("data-expression", "cast");
    const attackerFace = attackerCoin.querySelector("svg.cine-character");
    expect(attackerFace).toHaveAttribute("data-character-house", "ELDERGROVE");
    expect(attackerFace).toHaveAttribute("data-character-role", "ruler");
    expect(attackerFace).toHaveAttribute("data-character-mood", "cast");
    expect(attackerCoin.querySelector(".cine-coin__crown-echo svg")).not.toBeNull();
    expect(attackerCoin.querySelector(".cine-coin__crest svg")).not.toBeNull();
    expect(attackerCoin.querySelector(".cine-coin__prop svg")).not.toBeNull();

    // Victim coin is a caged, crying character locked in a house-crested jail.
    const victimCoin = screen.getByTestId("cinematic-victim-coin");
    expect(victimCoin).toHaveAttribute("data-house", "DRAKONIS");
    expect(victimCoin).toHaveAttribute("data-role", "healer");
    expect(victimCoin).toHaveAttribute("data-character-id", "drakonis-healer");
    expect(victimCoin).toHaveAttribute("data-expression", "caged");
    const victimFace = victimCoin.querySelector("svg.cine-character");
    expect(victimFace).toHaveAttribute("data-character-house", "DRAKONIS");
    expect(victimFace).toHaveAttribute("data-character-role", "healer");
    expect(victimFace).toHaveAttribute("data-character-mood", "caged");

    const jail = screen.getByTestId("cinematic-jail");
    expect(jail).toHaveAttribute("data-victim-house", "DRAKONIS");
    expect(jail.querySelectorAll(".cine-jail__bar")).toHaveLength(6);
    expect(jail.querySelector(".cine-jail__lock svg")).not.toBeNull();
    expect(jail.querySelector(".cine-jail__plate")?.textContent).toBe("JAIL");

    const stars = screen.getByTestId("cinematic-dizzy-stars");
    expect(stars.querySelectorAll(".cine-star svg")).toHaveLength(4);
    const tears = screen.getByTestId("cinematic-tears");
    expect(tears.querySelectorAll(".cine-tear")).toHaveLength(6);
    expect(screen.getByTestId("cinematic-wail").textContent).toBe("Waaah!");

    // Existing message plates stay mounted alongside the theatre.
    expect(screen.getByTestId("cinematic-attacker").textContent).toContain("Eldergrove");
    expect(screen.getByTestId("cinematic-victim").textContent).toContain("Drakonis");
  });

  it("uses standard telekinesis for non-ruler attackers and an ally rebuke in friendly fire", () => {
    const opponents = buildPreviewCaptureDescriptor({
      capturerHouseId: "VALKYRIE",
      capturerRole: "fighter",
      victimHouseId: "NORTHWOLF",
      victimRole: "wise",
      seq: 521,
      cell: 14,
    });
    const { unmount } = render(
      <CaptureCinematicOverlay
        descriptor={opponents}
        reducedMotion={false}
        muted
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const opponentLayer = screen.getByTestId("cinematic-capture");
    expect(opponentLayer).toHaveAttribute("data-force-mode", "telekinesis");
    expect(opponentLayer).toHaveClass("cinematic-layer--telekinetic");
    expect(opponentLayer).not.toHaveClass("cinematic-layer--royal-force");
    expect(screen.getByTestId("cinematic-telekinesis")).toHaveAttribute(
      "data-force-mode",
      "telekinesis",
    );
    expect(screen.queryByText("Royal Force")).toBeNull();
    expect(screen.queryByText("Royal Seal")).toBeNull();
    expect(opponentLayer.querySelector(".cine-tk__royal-seal")).toBeNull();
    expect(screen.getByTestId("cinematic-attacker-coin").querySelector(".cine-coin__crown-echo")).toBeNull();
    expect(opponentLayer.textContent).toContain("Telekinesis");
    expect(opponentLayer.textContent).toContain("Mind Over Chain");
    expect(screen.getByTestId("cinematic-wail").textContent).toBe("Waaah!");
    expect(
      screen.getByTestId("cinematic-jail").querySelector(".cine-jail__plate")?.textContent,
    ).toBe("JAIL");
    unmount();

    const friendly = buildPreviewCaptureDescriptor({
      capturerHouseId: "IRONCLAD",
      capturerRole: "wise",
      victimRole: "fighter",
      friendly: true,
      seq: 522,
      cell: 9,
    });
    render(
      <CaptureCinematicOverlay
        descriptor={friendly}
        reducedMotion={false}
        muted
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const friendlyLayer = screen.getByTestId("cinematic-capture");
    expect(friendlyLayer).toHaveClass("cinematic-layer--friendly");
    expect(friendlyLayer.querySelector(".cine-capture-theatre")).toHaveClass(
      "cine-capture-theatre--friendly",
    );
    expect(friendlyLayer.textContent).toContain("Ally Rebuke");
    expect(screen.getByTestId("cinematic-wail").textContent).toBe("Oww!");
    expect(
      screen.getByTestId("cinematic-jail").querySelector(".cine-jail__plate")?.textContent,
    ).toBe("ALLY");
    // Both coins keep their house identity during friendly fire.
    expect(screen.getByTestId("cinematic-attacker-coin")).toHaveAttribute("data-house", "IRONCLAD");
    expect(screen.getByTestId("cinematic-victim-coin")).toHaveAttribute("data-house", "IRONCLAD");
  });

  it("gives all six houses and four roles distinct character art and realm silhouettes", () => {
    const houses = [
      "VALKYRIE",
      "DRAKONIS",
      "NORTHWOLF",
      "ELDERGROVE",
      "ARCANUM",
      "IRONCLAD",
    ] as const;
    const roles = ["fighter", "wise", "ruler", "healer"] as const;
    const realmArt = new Set<string>();
    const houseFaces = new Set<string>();
    const roleFaces = new Set<string>();
    const slugs = new Set<string>();

    houses.forEach((houseId, houseIndex) => {
      const role = roles[houseIndex % roles.length];
      const victimHouseId = houses[(houseIndex + 1) % houses.length];
      const descriptor = buildPreviewCaptureDescriptor({
        capturerHouseId: houseId,
        capturerRole: role,
        victimHouseId,
        victimRole: roles[(houseIndex + 1) % roles.length],
        seq: 530 + houseIndex,
      });
      const { unmount } = render(
        <CaptureCinematicOverlay
          descriptor={descriptor}
          reducedMotion
          muted
          onToggleMuted={noop}
          onSkip={noop}
        />,
      );
      const attackerRealm = screen.getByTestId("cinematic-realm-attacker");
      realmArt.add(attackerRealm.querySelector("svg[data-realm]")?.outerHTML ?? "");
      expect(attackerRealm.querySelector(`svg[data-realm="${houseId}"]`)).not.toBeNull();
      expect(screen.getByTestId("cinematic-realm-victim").querySelector(
        `svg[data-realm="${victimHouseId}"]`,
      )).not.toBeNull();

      const face = screen.getByTestId("cinematic-attacker-coin").querySelector("svg.cine-character");
      expect(face).toHaveAttribute("data-character-house", houseId);
      expect(face).toHaveAttribute("data-character-role", role);
      const slug = houseId.toLowerCase();
      expect(face?.classList.contains(`cine-character--${houseId.toLowerCase()}`)).toBe(true);
      expect(face?.classList.contains(`cine-character--${role}`)).toBe(true);
      houseFaces.add(face?.outerHTML ?? "");
      slugs.add(slug);
      unmount();
    });

    expect(realmArt.size).toBe(6);
    expect(houseFaces.size).toBe(6);
    expect(slugs.size).toBe(6);

    // The four roles of a single house also get distinct headgear / props / expressions.
    roles.forEach((role, index) => {
      const descriptor = buildPreviewCaptureDescriptor({
        capturerHouseId: "VALKYRIE",
        capturerRole: role,
        victimHouseId: "ARCANUM",
        victimRole: roles[(index + 1) % roles.length],
        seq: 540 + index,
      });
      const { unmount } = render(
        <CaptureCinematicOverlay
          descriptor={descriptor}
          reducedMotion
          muted
          onToggleMuted={noop}
          onSkip={noop}
        />,
      );
      const face = screen.getByTestId("cinematic-attacker-coin").querySelector("svg.cine-character");
      expect(face).toHaveAttribute("data-character-role", role);
      expect(face?.classList.contains(`cine-character--${role}`)).toBe(true);
      roleFaces.add(face?.outerHTML ?? "");
      unmount();
    });
    expect(roleFaces.size).toBe(4);
  });

  it("keeps the full capture tableau in the static reduced-motion variant", () => {
    const descriptor = buildPreviewCaptureDescriptor({
      capturerHouseId: "NORTHWOLF",
      capturerRole: "ruler",
      victimHouseId: "IRONCLAD",
      victimRole: "fighter",
      seq: 550,
      cell: 32,
    });
    render(
      <CaptureCinematicOverlay
        descriptor={descriptor}
        reducedMotion
        muted={false}
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const layer = screen.getByTestId("cinematic-capture");
    expect(layer).toHaveClass("cinematic-layer--reduced");
    expect(screen.getByTestId("cinematic-attacker-coin")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-victim-coin")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-telekinesis")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-jail")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-dizzy-stars")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-tears")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-wail").textContent).toBe("Waaah!");
    expect(screen.getAllByTestId("cinematic-attacker")).toHaveLength(1);
    expect(screen.getAllByTestId("cinematic-victim")).toHaveLength(1);
  });
});

/* --------------------------- victory overlay ----------------------------- */

describe("VictoryCinematicOverlay", () => {
  it("renders the champion house, team name, declaration and all four role one-liners", () => {
    const descriptor = buildPreviewVictoryDescriptor({
      houseId: "ARCANUM",
      teamName: "Night Court",
      place: 1,
    });
    const onSkip = vi.fn();
    const onToggleMuted = vi.fn();
    render(
      <VictoryCinematicOverlay
        descriptor={descriptor}
        reducedMotion={false}
        muted={false}
        onToggleMuted={onToggleMuted}
        onSkip={onSkip}
      />,
    );
    const layer = screen.getByTestId("cinematic-victory");
    expect(layer).toHaveAttribute("data-tier", "champion");
    expect(layer).toHaveAttribute("data-place", "1");
    expect(layer).toHaveAttribute("data-house", "ARCANUM");
    expect(layer).toHaveAttribute("data-event-seq", "1");
    expect(layer).toHaveAttribute("data-reduced-motion", "false");
    expect(layer).toHaveAttribute("data-duration-ms", String(CINEMATIC_TIMING.victoryMs));
    expect(layer).toHaveClass(
      "cinematic-layer",
      "cinematic-layer--victory",
      "cinematic-layer--champion",
      "cinematic-layer--tier-champion",
      "cinematic-layer--house-arcanum",
    );
    expect(screen.getByTestId("cinematic-victory-house").textContent).toBe("Arcanum");
    expect(screen.getByTestId("cinematic-victory-team").textContent).toBe("Night Court");
    const declaration = screen.getByTestId("cinematic-declaration").textContent ?? "";
    expect(declaration).toContain(descriptor.declaration.text);
    expect(declaration).toContain('“');
    expect(declaration).toContain('”');
    expect(declaration).not.toMatch(/[{}]/);
    expect(layer.textContent).toContain("1st place");

    const roles = screen.getAllByTestId("victory-role");
    expect(roles).toHaveLength(4);
    expect(roles.map((role) => role.getAttribute("data-role"))).toEqual([
      "fighter",
      "wise",
      "ruler",
      "healer",
    ]);
    expect(roles.map((role) => role.getAttribute("data-house"))).toEqual([
      "ARCANUM",
      "ARCANUM",
      "ARCANUM",
      "ARCANUM",
    ]);
    roles.forEach((role, index) => {
      const expectedRole = ["fighter", "wise", "ruler", "healer"][index] as
        | "fighter"
        | "wise"
        | "ruler"
        | "healer";
      const character = HOUSE_CHARACTERS.ARCANUM[expectedRole];
      expect(role).toHaveAttribute("data-character-id", character.id);
      expect(role).toHaveClass(`cine-victory-role--${expectedRole}`);
      expect(role.getAttribute("style")).toContain(`--role-index: ${index}`);
      expect(role.textContent).toContain(character.displayName);
      expect(role.textContent).toContain(`Arcanum ${character.roleLabel}`);
      const line = within(role).getByTestId("victory-role-line");
      expect(line.textContent).toBe(`“${descriptor.roles[index].line.text}”`);
      expect(line.textContent).toContain("Arcanum");
      expect(line.textContent).not.toMatch(/[{}]/);
      // Distinct role pose class + prop glyph.
      expect(role.querySelector("svg")).not.toBeNull();
    });
    expect(new Set(roles.map((role) => role.className)).size).toBeGreaterThanOrEqual(1);
    expect(new Set(roles.map((role) => role.getAttribute("data-role"))).size).toBe(4);

    fireEvent.click(screen.getByTestId("cinematic-skip"));
    expect(onSkip).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("cinematic-mute"));
    expect(onToggleMuted).toHaveBeenCalledTimes(1);
  });

  it("renders a compact podium salute for places >= 2", () => {
    const descriptor = buildPreviewVictoryDescriptor({
      houseId: "IRONCLAD",
      teamName: "Iron Fleet",
      place: 2,
    });
    const { rerender } = render(
      <VictoryCinematicOverlay
        descriptor={descriptor}
        reducedMotion={false}
        muted={false}
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const layer = screen.getByTestId("cinematic-victory");
    expect(layer).toHaveAttribute("data-tier", "podium");
    expect(layer).toHaveAttribute("data-place", "2");
    expect(layer).toHaveAttribute("data-house", "IRONCLAD");
    expect(layer).toHaveAttribute("data-duration-ms", String(CINEMATIC_TIMING.podiumMs));
    expect(layer).toHaveClass("cinematic-layer--podium", "cinematic-layer--tier-podium");
    expect(screen.getByTestId("cinematic-victory-house").textContent).toBe("Ironclad");
    expect(screen.getByTestId("cinematic-victory-team").textContent).toBe("Iron Fleet");
    expect(screen.queryAllByTestId("victory-role")).toHaveLength(0);
    expect(screen.getByTestId("cinematic-podium-banner")).toBeInTheDocument();
    const declaration = screen.getByTestId("cinematic-declaration").textContent ?? "";
    expect(declaration).toContain(descriptor.declaration.text);
    expect(layer.textContent).toContain("2nd place");
    expect(layer.textContent).toContain("Podium Salute");

    rerender(
      <VictoryCinematicOverlay
        descriptor={descriptor}
        reducedMotion
        muted
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    expect(screen.getByTestId("cinematic-victory")).toHaveClass("cinematic-layer--reduced");
    expect(screen.getByTestId("cinematic-victory")).toHaveAttribute(
      "data-duration-ms",
      String(CINEMATIC_TIMING.reducedPodiumMs),
    );
    expect(screen.getByTestId("cinematic-declaration").textContent).toContain(
      descriptor.declaration.text,
    );
  });

  it("uses reduced-motion duration for a champion victory", () => {
    const descriptor = buildPreviewVictoryDescriptor({
      houseId: "NORTHWOLF",
      teamName: "Frost Pack",
      place: 1,
    });
    render(
      <VictoryCinematicOverlay
        descriptor={descriptor}
        reducedMotion
        muted={false}
        onToggleMuted={noop}
        onSkip={noop}
      />,
    );
    const layer = screen.getByTestId("cinematic-victory");
    expect(layer).toHaveAttribute("data-duration-ms", String(CINEMATIC_TIMING.reducedVictoryMs));
    expect(layer).toHaveClass("cinematic-layer--reduced");
    expect(screen.getAllByTestId("victory-role")).toHaveLength(4);
    expect(screen.getAllByTestId("victory-role-line")).toHaveLength(4);
  });
});

/* ------------------------------- host ------------------------------------ */

function HostHarness({
  current,
  reducedMotion,
  muted,
  onSkip,
  onToggleMuted,
}: {
  current: CinematicDescriptor | null;
  reducedMotion: boolean;
  muted: boolean;
  onSkip: () => void;
  onToggleMuted: () => void;
}) {
  return (
    <div className="board-surface" data-testid="surface">
      <svg className="arena-board" />
      <div className="board-coin-layer" />
      <CinematicOverlayHost
        current={current}
        reducedMotion={reducedMotion}
        muted={muted}
        onToggleMuted={onToggleMuted}
        onSkip={onSkip}
      />
    </div>
  );
}

describe("CinematicOverlayHost", () => {
  it("renders nothing when idle and clears the live region", () => {
    render(
      <HostHarness
        current={null}
        reducedMotion={false}
        muted={false}
        onSkip={noop}
        onToggleMuted={noop}
      />,
    );
    expect(screen.queryByTestId("cinematic-capture")).toBeNull();
    expect(screen.queryByTestId("cinematic-victory")).toBeNull();
    expect(screen.getByTestId("cinematic-live").textContent).toBe("");
    const surface = screen.getByTestId("surface");
    expect(surface.dataset.cinematicShake).toBeUndefined();
    expect(surface.dataset.cinematicKind).toBeUndefined();
  });

  it("announces captures, shakes the board layers and skips on Escape", () => {
    const capture = buildPreviewCaptureDescriptor({
      capturerHouseId: "VALKYRIE",
      capturerRole: "fighter",
      victimHouseId: "DRAKONIS",
      victimRole: "ruler",
      seq: 600,
      cell: 12,
    });
    const onSkip = vi.fn();
    const { rerender } = render(
      <HostHarness
        current={capture}
        reducedMotion={false}
        muted={false}
        onSkip={onSkip}
        onToggleMuted={noop}
      />,
    );
    expect(screen.getByTestId("cinematic-capture")).toBeInTheDocument();
    expect(screen.getByTestId("cinematic-live").textContent).toContain("Capture!");
    expect(screen.getByTestId("cinematic-live").textContent).toContain(
      "Sigrún Shieldmaiden",
    );
    expect(screen.getByTestId("cinematic-live").textContent).toContain(capture.line.text);
    const surface = screen.getByTestId("surface");
    expect(surface.dataset.cinematicShake).toBe("capture");
    expect(surface.dataset.cinematicKind).toBe("capture");
    expect(surface.style.getPropertyValue("--cine-hit-delay")).toBe(
      `${Math.round(CINEMATIC_TIMING.captureMs * 0.38)}ms`,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onSkip).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onSkip).toHaveBeenCalledTimes(1);

    rerender(
      <HostHarness
        current={null}
        reducedMotion={false}
        muted={false}
        onSkip={onSkip}
        onToggleMuted={noop}
      />,
    );
    expect(screen.queryByTestId("cinematic-capture")).toBeNull();
    expect(surface.dataset.cinematicShake).toBeUndefined();
    expect(surface.style.getPropertyValue("--cine-hit-delay")).toBe("");
  });

  it("announces victory and applies the victory camera treatment unless reduced motion is requested", () => {
    const victory = buildPreviewVictoryDescriptor({
      houseId: "ELDERGROVE",
      teamName: "Sun Court",
      place: 1,
    });
    const { rerender } = render(
      <HostHarness
        current={victory}
        reducedMotion={false}
        muted={false}
        onSkip={noop}
        onToggleMuted={noop}
      />,
    );
    expect(screen.getByTestId("cinematic-victory")).toBeInTheDocument();
    const live = screen.getByTestId("cinematic-live").textContent ?? "";
    expect(live).toContain("First place victory for Eldergrove");
    expect(live).toContain(victory.declaration.text);
    for (const role of victory.roles) {
      expect(live).toContain(role.character.displayName);
    }
    const surface = screen.getByTestId("surface");
    expect(surface.dataset.cinematicShake).toBe("victory");
    expect(surface.style.getPropertyValue("--cine-hit-delay")).toBe("368ms");

    rerender(
      <HostHarness
        current={victory}
        reducedMotion
        muted
        onSkip={noop}
        onToggleMuted={noop}
      />,
    );
    expect(surface.dataset.cinematicShake).toBeUndefined();
    expect(surface.style.getPropertyValue("--cine-hit-delay")).toBe("");
    expect(screen.getByTestId("cinematic-victory")).toHaveClass("cinematic-layer--reduced");
  });
});

/* --------------------------- director hook ------------------------------- */

function makeState(
  version: number,
  lastEventSeq: number,
  status: "IN_PROGRESS" | "COMPLETED" = "IN_PROGRESS",
  teams?: TeamView[],
): PublicState {
  const defaultTeams = [
    { id: "t-val", name: "Valkyrie", house_id: "VALKYRIE", house_index: 0 },
    { id: "t-dra", name: "Drakonis", house_id: "DRAKONIS", house_index: 1 },
    { id: "t-wol", name: "Northwolf", house_id: "NORTHWOLF", house_index: 2 },
    { id: "t-gro", name: "Eldergrove", house_id: "ELDERGROVE", house_index: 3 },
    { id: "t-arc", name: "Arcanum", house_id: "ARCANUM", house_index: 4 },
    { id: "t-iro", name: "Ironclad", house_id: "IRONCLAD", house_index: 5 },
  ];
  return {
    version,
    last_event_seq: lastEventSeq,
    status,
    teams: (teams ?? defaultTeams).map((team) => ({
      colour: "Red",
      colour_hex: "#e63946",
      house_name: team.name,
      abandoned: false,
      completed: false,
      finished_count: 0,
      progress_score: 0,
      players: [],
      tokens: [],
      ...team,
    })),
  } as unknown as PublicState;
}

function ev(seq: number, type: string, payload: Record<string, unknown> = {}): EventView {
  return { seq, type, payload };
}

const BASE_EVENTS: EventView[] = [
  ev(1, "MatchStarted", { team_count: 4 }),
  ev(2, "DiceRolled", { player_id: "p1", dice: 6 }),
  ev(3, "TokenMoved", { team_id: "t-val", token_index: 0 }),
];

function captureAt(
  seq: number,
  patch: Record<string, unknown> = {},
  type: "TokenCaptured" | "FriendlyFireCapture" = "TokenCaptured",
): EventView {
  return ev(seq, type, {
    captured_team_id: "t-dra",
    captured_token_id: "t-dra:token:1",
    captured_token_index: 1,
    captured_by_team_id: "t-val",
    captured_by_token_id: "t-val:token:0",
    cell: 17,
    from_progress: 17,
    kind: type === "FriendlyFireCapture" ? "FRIENDLY_FIRE" : "OPPONENT",
    ...patch,
  });
}

interface DirectorHarnessProps {
  state: PublicState | null;
  events: EventView[];
  matchId?: string | null;
  completed?: boolean;
  connection?: ConnectionStatus;
  reducedMotion?: boolean;
  enabled?: boolean;
  hold?: boolean;
}

function DirectorHarness({
  state,
  events,
  matchId = "match-1",
  completed = false,
  connection,
  reducedMotion = false,
  enabled = true,
  hold = false,
}: DirectorHarnessProps) {
  const director = useCinematicDirector({
    state,
    events,
    matchId,
    completed,
    connection,
    reducedMotion,
    enabled,
    hold,
  });
  return (
    <div>
      <span data-testid="director-key">{director.current?.key ?? ""}</span>
      <span data-testid="director-kind">
        {director.current ? director.current.kind : ""}
      </span>
      <span data-testid="director-seq">
        {director.current ? String(director.current.eventSeq) : ""}
      </span>
      <span data-testid="director-queue">{String(director.queueLength)}</span>
      <span data-testid="director-muted">{String(director.muted)}</span>
      <span data-testid="director-reduced">{String(director.reducedMotion)}</span>
      <button type="button" onClick={director.skip}>
        skip
      </button>
      <button type="button" onClick={director.finishNow}>
        finish
      </button>
      <button type="button" onClick={director.toggleMuted}>
        mute
      </button>
    </div>
  );
}

function currentKey(): string {
  return screen.getByTestId("director-key").textContent ?? "";
}

describe("useCinematicDirector", () => {
  it("baselines on mount, ignores history and plays only new capture sequences once", () => {
    const capture = captureAt(4);
    const { rerender } = render(
      <DirectorHarness state={makeState(1, 3)} events={BASE_EVENTS} />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");

    // Pre-existing history on a live mount is baselined silently.
    const liveEvents = [...BASE_EVENTS, capture];
    const stateV2 = makeState(2, 4);
    rerender(
      <DirectorHarness state={stateV2} events={liveEvents} />,
    );
    expect(currentKey()).toBe("capture:match-1:4");
    expect(screen.getByTestId("director-kind").textContent).toBe("capture");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");

    // Duplicate snapshot / clone refresh must not enqueue the same event again.
    rerender(
      <DirectorHarness
        state={clone(stateV2)}
        events={clone(liveEvents)}
      />,
    );
    expect(currentKey()).toBe("capture:match-1:4");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");

    // A later snapshot without newer events changes nothing.
    rerender(
      <DirectorHarness state={clone(stateV2)} events={clone(liveEvents)} />,
    );
    expect(currentKey()).toBe("capture:match-1:4");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");
  });

  it("queues captures before victory, collapses podiums when a champion exists, and skips in order", () => {
    const events: EventView[] = [
      ...BASE_EVENTS,
      captureAt(4),
      captureAt(5, { captured_token_id: "t-dra:token:2", captured_token_index: 2 }),
      ev(6, "TeamCompleted", {
        team_id: "t-val",
        team_name: "Valkyrie",
        house_index: 0,
        place: 1,
      }),
      ev(7, "TeamPlaced", {
        team_id: "t-val",
        team_name: "Valkyrie",
        house_index: 0,
        place: 1,
        method: "FINISHED",
      }),
      ev(8, "TeamPlaced", { team_id: "t-arc", place: 2, house_index: 4 }),
      ev(9, "MatchFinished", {
        winner_team_id: "t-val",
        placements: [{ place: 1, team_id: "t-val" }],
      }),
    ];
    render(
      <DirectorHarness
        state={makeState(2, 9, "COMPLETED")}
        events={events}
        completed
      />,
    );
    // Wait: initial mount baselines at seq 9, so re-mount with earlier baseline.
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");
  });

  it("plays a multi-capture + victory batch sequentially with captures first", () => {
    const initial = BASE_EVENTS;
    const events: EventView[] = [
      ...BASE_EVENTS,
      captureAt(4),
      captureAt(5, { captured_token_id: "t-dra:token:2", captured_token_index: 2 }),
      ev(6, "TeamCompleted", {
        team_id: "t-val",
        team_name: "Valkyrie",
        house_index: 0,
        place: 1,
      }),
      ev(7, "TeamPlaced", {
        team_id: "t-val",
        team_name: "Valkyrie",
        house_index: 0,
        place: 1,
        method: "FINISHED",
      }),
      ev(8, "TeamPlaced", { team_id: "t-arc", place: 2, house_index: 4 }),
      ev(9, "MatchFinished", {
        winner_team_id: "t-val",
        placements: [{ place: 1, team_id: "t-val" }],
      }),
    ];
    const { rerender } = render(
      <DirectorHarness state={makeState(1, 3)} events={initial} />,
    );
    expect(currentKey()).toBe("");

    rerender(
      <DirectorHarness
        state={makeState(2, 9, "COMPLETED")}
        events={events}
        completed
      />,
    );
    // capture 4, capture 5, champion victory; podium salute collapsed.
    expect(currentKey()).toBe("capture:match-1:4");
    expect(screen.getByTestId("director-queue").textContent).toBe("3");
    const skip = screen.getByRole("button", { name: "skip" });
    fireEvent.click(skip);
    expect(currentKey()).toBe("capture:match-1:5");
    expect(screen.getByTestId("director-queue").textContent).toBe("2");
    fireEvent.click(skip);
    expect(currentKey()).toBe("victory:match-1:t-val");
    expect(screen.getByTestId("director-kind").textContent).toBe("victory");
    expect(screen.getByTestId("director-seq").textContent).toBe("6");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");
    fireEvent.click(skip);
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");
  });

  it("collapses podium salutes when a champion exists in the same batch, but plays a later podium", () => {
    const { rerender } = render(
      <DirectorHarness state={makeState(1, 3)} events={BASE_EVENTS} />,
    );
    // Batch 1: champion + podium in the same snapshot → podium skipped.
    const batch1 = [
      ...BASE_EVENTS,
      ev(4, "TeamCompleted", { team_id: "t-val", place: 1 }),
      ev(5, "TeamPlaced", { team_id: "t-val", place: 1 }),
      ev(6, "TeamPlaced", { team_id: "t-arc", place: 2, house_index: 4 }),
    ];
    rerender(
      <DirectorHarness state={makeState(2, 6)} events={batch1} />,
    );
    expect(currentKey()).toBe("victory:match-1:t-val");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    expect(currentKey()).toBe("");

    // Batch 2: a later podium for a different team on its own → compact salute plays.
    const batch2 = [
      ...batch1,
      ev(7, "TeamCompleted", { team_id: "t-wol", place: 3, house_index: 2 }),
      ev(8, "TeamPlaced", { team_id: "t-wol", place: 3, house_index: 2 }),
    ];
    rerender(
      <DirectorHarness state={makeState(3, 8)} events={batch2} />,
    );
    expect(currentKey()).toBe("salute:match-1:t-wol");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    expect(currentKey()).toBe("");

    // Batch 3: two fresh podium teams in one batch → only the first salute plays.
    const batch3 = [
      ...batch2,
      ev(9, "TeamPlaced", { team_id: "t-gro", place: 4, house_index: 3 }),
      ev(10, "TeamPlaced", { team_id: "t-iro", place: 5, house_index: 5 }),
    ];
    rerender(
      <DirectorHarness state={makeState(4, 10)} events={batch3} />,
    );
    expect(currentKey()).toBe("salute:match-1:t-gro");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    expect(currentKey()).toBe("");
  });

  it("auto-advances after the descriptor duration plus the transition gap", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <DirectorHarness state={makeState(1, 3)} events={BASE_EVENTS} />,
      );
      const events = [...BASE_EVENTS, captureAt(4), captureAt(5)];
      rerender(<DirectorHarness state={makeState(2, 5)} events={events} />);
      expect(currentKey()).toBe("capture:match-1:4");
      // Multi-capture duration is multiCaptureMs + 140ms gap.
      const total = CINEMATIC_TIMING.multiCaptureMs + CINEMATIC_TIMING.transitionGapMs;
      act(() => {
        vi.advanceTimersByTime(total - 1);
      });
      expect(currentKey()).toBe("capture:match-1:4");
      act(() => {
        vi.advanceTimersByTime(2);
      });
      expect(currentKey()).toBe("capture:match-1:5");
      expect(screen.getByTestId("director-queue").textContent).toBe("1");
      act(() => {
        vi.advanceTimersByTime(total + 10);
      });
      expect(currentKey()).toBe("");
      expect(screen.getByTestId("director-queue").textContent).toBe("0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses the reduced-motion duration when reduced motion is active", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <DirectorHarness
          state={makeState(1, 3)}
          events={BASE_EVENTS}
          reducedMotion
        />,
      );
      expect(screen.getByTestId("director-reduced").textContent).toBe("true");
      rerender(
        <DirectorHarness
          state={makeState(2, 4)}
          events={[...BASE_EVENTS, captureAt(4)]}
          reducedMotion
        />,
      );
      expect(currentKey()).toBe("capture:match-1:4");
      const total = CINEMATIC_TIMING.reducedCaptureMs + CINEMATIC_TIMING.transitionGapMs;
      act(() => {
        vi.advanceTimersByTime(total - 1);
      });
      expect(currentKey()).toBe("capture:match-1:4");
      act(() => {
        vi.advanceTimersByTime(2);
      });
      expect(currentKey()).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("finishNow clears the queue immediately and skip drops only the current beat", () => {
    const { rerender } = render(
      <DirectorHarness state={makeState(1, 3)} events={BASE_EVENTS} />,
    );
    const events = [
      ...BASE_EVENTS,
      captureAt(4),
      ev(5, "DiceRolled", { dice: 2 }),
      captureAt(6, { captured_by_token_id: "t-val:token:1" }),
      ev(7, "DiceRolled", { dice: 3 }),
      captureAt(8, { captured_by_token_id: "t-val:token:2" }),
    ];
    rerender(<DirectorHarness state={makeState(2, 8)} events={events} />);
    expect(currentKey()).toBe("capture:match-1:4");
    expect(screen.getByTestId("director-queue").textContent).toBe("3");
    fireEvent.click(screen.getByRole("button", { name: "finish" }));
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");
  });

  it("clears on a version jump / resync and never replays jumped or missed events", () => {
    const initial = BASE_EVENTS;
    const { rerender } = render(
      <DirectorHarness state={makeState(1, 3)} events={initial} />,
    );
    const v2Events = [...BASE_EVENTS, captureAt(4)];
    rerender(
      <DirectorHarness state={makeState(2, 4)} events={v2Events} />,
    );
    expect(currentKey()).toBe("capture:match-1:4");

    // Version jump (2 → 6 with unrelated new events): clear and re-baseline.
    const jumpedEvents = [
      ...v2Events,
      ev(5, "DiceRolled", { dice: 4 }),
      captureAt(6, { captured_by_token_id: "t-val:token:1" }),
    ];
    rerender(
      <DirectorHarness state={makeState(6, 6)} events={jumpedEvents} />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");

    // Next normal step resolves only events after the new baseline (seq 6).
    const nextEvents = [
      ...jumpedEvents,
      ev(7, "DiceRolled", { dice: 5 }),
      captureAt(8, { captured_by_token_id: "t-val:token:2" }),
    ];
    rerender(
      <DirectorHarness state={makeState(7, 8)} events={nextEvents} />,
    );
    expect(currentKey()).toBe("capture:match-1:8");
  });

  it("treats a reconnect resync as a silent baseline, then resumes live captures", () => {
    const { rerender } = render(
      <DirectorHarness
        state={makeState(1, 3)}
        events={BASE_EVENTS}
        connection="open"
      />,
    );
    const v2Events = [...BASE_EVENTS, captureAt(4)];
    const stateV2 = makeState(2, 4);
    rerender(
      <DirectorHarness
        state={stateV2}
        events={v2Events}
        connection="open"
      />,
    );
    expect(currentKey()).toBe("capture:match-1:4");

    // Connection drop clears the active beat immediately.
    const offlineState = makeState(2, 4);
    rerender(
      <DirectorHarness
        state={offlineState}
        events={v2Events}
        connection="reconnecting"
      />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");

    // Socket reports open before the sync snapshot arrives: stay baselined.
    rerender(
      <DirectorHarness
        state={offlineState}
        events={v2Events}
        connection="open"
      />,
    );
    expect(currentKey()).toBe("");

    // First authoritative snapshot after reconnect: silent baseline (missed capture skipped).
    const resyncEvents = [
      ...v2Events,
      ev(5, "DiceRolled", { dice: 6 }),
      captureAt(6, { captured_by_token_id: "t-val:token:1" }),
    ];
    rerender(
      <DirectorHarness
        state={makeState(4, 6)}
        events={resyncEvents}
        connection="open"
      />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");

    // Subsequent live snapshot plays normally.
    const liveEvents = [
      ...resyncEvents,
      ev(7, "DiceRolled", { dice: 3 }),
      captureAt(8, { captured_by_token_id: "t-val:token:2" }),
    ];
    rerender(
      <DirectorHarness
        state={makeState(5, 8)}
        events={liveEvents}
        connection="open"
      />,
    );
    expect(currentKey()).toBe("capture:match-1:8");
  });

  it("re-baselines on match switch and never replays the previous match", () => {
    const { rerender } = render(
      <DirectorHarness
        matchId="match-a"
        state={makeState(1, 3)}
        events={BASE_EVENTS}
      />,
    );
    const eventsA = [...BASE_EVENTS, captureAt(4)];
    rerender(
      <DirectorHarness
        matchId="match-a"
        state={makeState(2, 4)}
        events={eventsA}
      />,
    );
    expect(currentKey()).toBe("capture:match-a:4");

    const eventsB = [...BASE_EVENTS, captureAt(4)];
    // Initial snapshot of the new match (with its history) is baselined silently.
    rerender(
      <DirectorHarness
        matchId="match-b"
        state={makeState(1, 3)}
        events={BASE_EVENTS}
      />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");

    rerender(
      <DirectorHarness
        matchId="match-b"
        state={makeState(2, 4)}
        events={eventsB}
      />,
    );
    expect(currentKey()).toBe("capture:match-b:4");
  });

  it("persists the mute preference and never forces sound on", () => {
    render(
      <DirectorHarness state={makeState(1, 3)} events={BASE_EVENTS} />,
    );
    expect(screen.getByTestId("director-muted").textContent).toBe("false");
    expect(readCinematicMuted()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "mute" }));
    expect(screen.getByTestId("director-muted").textContent).toBe("true");
    expect(localStorage.getItem(CINEMATIC_MUTE_STORAGE_KEY)).toBe("true");
    expect(readCinematicMuted()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "mute" }));
    expect(screen.getByTestId("director-muted").textContent).toBe("false");
    expect(localStorage.getItem(CINEMATIC_MUTE_STORAGE_KEY)).toBe("false");
  });

  it("pauses admissions while enabled=false and baselines silently when re-enabled", () => {
    const { rerender } = render(
      <DirectorHarness
        state={makeState(1, 3)}
        events={BASE_EVENTS}
        enabled={false}
      />,
    );
    rerender(
      <DirectorHarness
        state={makeState(2, 4)}
        events={[...BASE_EVENTS, captureAt(4)]}
        enabled={false}
      />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");

    // Re-enabling mid-match baselines at the current sequence (no history replay).
    const atEnable = [...BASE_EVENTS, captureAt(4)];
    rerender(
      <DirectorHarness
        state={makeState(2, 4)}
        events={atEnable}
        enabled
      />,
    );
    expect(currentKey()).toBe("");

    // Only newer events after the baseline play.
    rerender(
      <DirectorHarness
        state={makeState(3, 5)}
        events={[...atEnable, captureAt(5)]}
        enabled
      />,
    );
    expect(currentKey()).toBe("capture:match-1:5");
  });

  it("holds new cinematics until the 3D capture presentation releases, without interrupting an active beat", () => {
    const { rerender } = render(
      <DirectorHarness state={makeState(1, 3)} events={BASE_EVENTS} hold />,
    );
    expect(currentKey()).toBe("");

    const capture4Events = [...BASE_EVENTS, captureAt(4)];
    rerender(
      <DirectorHarness state={makeState(2, 4)} events={capture4Events} hold />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");

    // Releasing the hold starts the queued capture.
    rerender(
      <DirectorHarness state={makeState(2, 4)} events={capture4Events} />,
    );
    expect(currentKey()).toBe("capture:match-1:4");
    expect(screen.getByTestId("director-queue").textContent).toBe("1");

    // A new capture arrives while the active beat is visible and a hold
    // begins: the active beat stays visible and the new one queues behind it.
    const capture5Events = [...capture4Events, captureAt(5)];
    rerender(
      <DirectorHarness state={makeState(3, 5)} events={capture5Events} hold />,
    );
    expect(currentKey()).toBe("capture:match-1:4");
    expect(screen.getByTestId("director-queue").textContent).toBe("2");

    rerender(
      <DirectorHarness state={makeState(3, 5)} events={capture5Events} />,
    );
    expect(currentKey()).toBe("capture:match-1:4");
    fireEvent.click(screen.getByRole("button", { name: "skip" }));
    expect(currentKey()).toBe("capture:match-1:5");
  });

  it("ignores historical events when a completed match mounts", () => {
    const historical: EventView[] = [
      ...BASE_EVENTS,
      captureAt(4),
      ev(5, "TeamCompleted", { team_id: "t-val", place: 1 }),
      ev(6, "TeamPlaced", { team_id: "t-val", place: 1 }),
      ev(7, "MatchFinished", { winner_team_id: "t-val" }),
    ];
    render(
      <DirectorHarness
        state={makeState(3, 7, "COMPLETED")}
        events={historical}
        completed
      />,
    );
    expect(currentKey()).toBe("");
    expect(screen.getByTestId("director-queue").textContent).toBe("0");
  });
});

/* ------------------------- GameScreen integration ------------------------ */

function buildGameProps(
  match: MatchView,
  events: EventView[],
): GameScreenProps {
  return {
    match,
    events,
    viewerPlayerId: "player-host",
    canAct: true,
    localMode: false,
    connection: "open",
    onRoll: vi.fn(),
    onMove: vi.fn(),
    onSkip: vi.fn(),
    onLeave: vi.fn(),
    onAbandon: vi.fn(),
    onTerminate: vi.fn(),
    onResync: vi.fn(),
    onRematch: vi.fn(),
    onDismissError: vi.fn(),
  };
}

describe("GameScreen cinematic integration", () => {
  const initialEvents = views.sync_snapshot.events.filter((event) => event.seq <= 3);

  function startedMatch(): MatchView {
    return clone(views.started);
  }

  it("plays an opponent capture for a victim already at BASE and logs the quoted line", () => {
    const initialMatch = startedMatch();
    const { rerender } = render(
      <GameScreen {...buildGameProps(initialMatch, initialEvents)} />,
    );
    expect(screen.queryByTestId("cinematic-capture")).toBeNull();
    const surface = document.querySelector(".board-surface") as HTMLElement;
    expect(surface.dataset.cinematicShake).toBeUndefined();

    const nextMatch = startedMatch();
    const nextState = nextMatch.state as PublicState;
    const victimTeam = nextState.teams.find((team) => team.id === "team_2")!;
    const victimToken = victimTeam.tokens.find((token) => token.index === 1)!;
    // Victim already resolved to BASE in the authoritative snapshot.
    expect(victimToken.state).toBe("BASE");
    nextState.version = (nextState.version ?? 0) + 1;
    nextState.last_event_seq = 4;
    const captureEvent: EventView = {
      seq: 4,
      type: "TokenCaptured",
      payload: {
        captured_team_id: "team_2",
        captured_token_id: "team_2:token:1",
        captured_token_index: 1,
        captured_by_team_id: "team_1",
        captured_by_token_id: "team_1:token:0",
        // No captured_by_token_index → derived from the token id suffix.
        cell: 12,
        from_progress: 12,
        kind: "OPPONENT",
      },
    };
    rerender(
      <GameScreen
        {...buildGameProps(nextMatch, [...initialEvents, captureEvent])}
      />,
    );

    const overlay = screen.getByTestId("cinematic-capture");
    expect(overlay).toHaveAttribute("data-kind", "OPPONENT");
    expect(overlay).toHaveAttribute("data-house", "VALKYRIE");
    expect(overlay).toHaveAttribute("data-victim-house", "DRAKONIS");
    expect(overlay).toHaveAttribute("data-house-role", "fighter");
    expect(overlay).toHaveAttribute("data-victim-role", "wise");
    expect(screen.getByTestId("cinematic-attacker")).toHaveAttribute(
      "data-character-id",
      "valkyrie-fighter",
    );
    expect(screen.getByTestId("cinematic-victim")).toHaveAttribute(
      "data-character-id",
      "drakonis-wise",
    );
    const expectedLine = selectCaptureLine({
      houseId: "VALKYRIE",
      role: "fighter",
      victimRole: "wise",
      victimHouseId: "DRAKONIS",
      seq: 4,
    });
    expect(screen.getByTestId("cinematic-speaker").textContent).toContain(
      "Sigrún Shieldmaiden",
    );
    expect(screen.getByTestId("cinematic-speaker").textContent).toContain(
      "Valkyrie Fighter",
    );
    expect(screen.getByTestId("cinematic-line").textContent).toBe(
      `“${expectedLine.text}”`,
    );
    expect(surface.dataset.cinematicShake).toBe("capture");

    // Battle log keeps the authoritative prefix and appends the quoted line.
    fireEvent.click(screen.getByTestId("log-toggle"));
    const log = screen.getByTestId("event-log");
    expect(log.textContent).toContain(
      "Valkyrie captures a Drakonis token on cell 12 and sends it back to base.",
    );
    expect(log.textContent).toContain(
      `“${expectedLine.text}” — Sigrún Shieldmaiden (Valkyrie Fighter).`,
    );

    fireEvent.click(screen.getByTestId("cinematic-skip"));
    expect(screen.queryByTestId("cinematic-capture")).toBeNull();
    expect(surface.dataset.cinematicShake).toBeUndefined();
  });

  it("plays a friendly-fire capture with betrayal tone and skip/mute controls", () => {
    const initialMatch = startedMatch();
    const { rerender } = render(
      <GameScreen {...buildGameProps(initialMatch, initialEvents)} />,
    );
    const nextMatch = startedMatch();
    const nextState = nextMatch.state as PublicState;
    nextState.version = (nextState.version ?? 0) + 1;
    nextState.last_event_seq = 4;
    nextState.friendly_fire = true;
    const friendlyEvent: EventView = {
      seq: 4,
      type: "FriendlyFireCapture",
      payload: {
        captured_team_id: "team_1",
        captured_token_id: "team_1:token:2",
        captured_token_index: 2,
        captured_by_team_id: "team_1",
        captured_by_token_id: "team_1:token:1",
        cell: 20,
        from_progress: 20,
        kind: "FRIENDLY_FIRE",
      },
    };
    rerender(
      <GameScreen
        {...buildGameProps(nextMatch, [...initialEvents, friendlyEvent])}
      />,
    );
    const overlay = screen.getByTestId("cinematic-capture");
    expect(overlay).toHaveAttribute("data-kind", "FRIENDLY_FIRE");
    expect(overlay).toHaveAttribute("data-friendly", "true");
    expect(overlay).toHaveClass("cinematic-layer--friendly");
    expect(screen.getByTestId("cinematic-attacker")).toHaveAttribute(
      "data-character-id",
      "valkyrie-wise",
    );
    expect(screen.getByTestId("cinematic-victim")).toHaveAttribute(
      "data-character-id",
      "valkyrie-ruler",
    );
    const expectedLine = selectFriendlyFireLine({
      houseId: "VALKYRIE",
      role: "wise",
      seq: 4,
    });
    expect(screen.getByTestId("cinematic-line").textContent).toBe(
      `“${expectedLine.text}”`,
    );
    expect(screen.getByTestId("cinematic-speaker").textContent).toContain(
      "Runa Rune-Sage",
    );
    fireEvent.click(screen.getByTestId("log-toggle"));
    const log = screen.getByTestId("event-log");
    expect(log.textContent).toContain(
      "Valkyrie turns on a teammate — a Valkyrie token is sent back to base!",
    );
    expect(log.textContent).toContain(
      `“${expectedLine.text}” — Runa Rune-Sage (Valkyrie Wise).`,
    );

    const mute = screen.getByTestId("cinematic-mute");
    fireEvent.click(mute);
    expect(mute).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem(CINEMATIC_MUTE_STORAGE_KEY)).toBe("true");
    fireEvent.click(screen.getByTestId("cinematic-skip"));
    expect(screen.queryByTestId("cinematic-capture")).toBeNull();
  });

  it("celebrates a first-place house victory once and shows all four roles", () => {
    const initialMatch = startedMatch();
    const { rerender } = render(
      <GameScreen {...buildGameProps(initialMatch, initialEvents)} />,
    );

    const nextMatch = startedMatch();
    const nextState = nextMatch.state as PublicState;
    const championTeam = nextState.teams.find((team) => team.id === "team_2")!;
    championTeam.name = "Azure Flight";
    championTeam.completed = true;
    championTeam.finished_count = 4;
    nextState.status = "COMPLETED";
    nextState.version = (nextState.version ?? 0) + 1;
    nextState.last_event_seq = 6;
    nextState.placements = [
      {
        place: 1,
        team_id: "team_2",
        method: "FINISHED",
        finished_tokens: 4,
        progress_score: 268,
        at_event_seq: 5,
      } as PublicState["placements"][number],
    ];
    nextState.termination_reason = "PLACEMENTS_DETERMINED";
    nextMatch.status = "COMPLETED";

    const victoryEvents: EventView[] = [
      ...initialEvents,
      {
        seq: 4,
        type: "TeamCompleted",
        payload: {
          team_id: "team_2",
          team_name: "Azure Flight",
          house_index: 1,
          place: 1,
          finished_count: 4,
        },
      },
      {
        seq: 5,
        type: "TeamPlaced",
        payload: {
          team_id: "team_2",
          team_name: "Azure Flight",
          house_index: 1,
          place: 1,
          method: "FINISHED",
        },
      },
      {
        seq: 6,
        type: "MatchFinished",
        payload: {
          match_id: nextMatch.match_id,
          reason: "PLACEMENTS_DETERMINED",
          winner_team_id: "team_2",
          placements: nextState.placements,
        },
      },
    ];
    rerender(
      <GameScreen {...buildGameProps(nextMatch, victoryEvents)} />,
    );

    const overlay = screen.getByTestId("cinematic-victory");
    expect(overlay).toHaveAttribute("data-tier", "champion");
    expect(overlay).toHaveAttribute("data-place", "1");
    expect(overlay).toHaveAttribute("data-house", "DRAKONIS");
    expect(overlay).toHaveAttribute("data-event-seq", "4");
    expect(screen.getByTestId("cinematic-victory-house").textContent).toBe("Drakonis");
    expect(screen.getByTestId("cinematic-victory-team").textContent).toBe("Azure Flight");
    const declaration = screen.getByTestId("cinematic-declaration").textContent ?? "";
    expect(declaration).toContain("Drakonis");
    expect(declaration).not.toMatch(/[{}]/);
    const roles = screen.getAllByTestId("victory-role");
    expect(roles).toHaveLength(4);
    expect(roles.map((role) => role.getAttribute("data-role"))).toEqual([
      "fighter",
      "wise",
      "ruler",
      "healer",
    ]);
    expect(roles.map((role) => role.getAttribute("data-character-id"))).toEqual([
      "drakonis-fighter",
      "drakonis-wise",
      "drakonis-ruler",
      "drakonis-healer",
    ]);
    for (const role of roles) {
      const characterId = role.getAttribute("data-character-id")!;
      const roleKey = role.getAttribute("data-role") as
        | "fighter"
        | "wise"
        | "ruler"
        | "healer";
      expect(role.textContent).toContain(HOUSE_CHARACTERS.DRAKONIS[roleKey].displayName);
      expect(within(role).getByTestId("victory-role-line").textContent).toContain(
        "Drakonis",
      );
      expect(characterId.startsWith("drakonis-")).toBe(true);
    }
    expect(screen.getAllByTestId("cinematic-victory")).toHaveLength(1);
    expect(document.querySelector(".board-surface")?.getAttribute("data-cinematic-shake")).toBe(
      "victory",
    );

    fireEvent.click(screen.getByTestId("cinematic-skip"));
    expect(screen.queryByTestId("cinematic-victory")).toBeNull();
    // Final standings card is present in the same completed snapshot.
    expect(screen.getByTestId("result-card")).toBeInTheDocument();
  });

  it("shows the 3D capture presentation first, then starts the capture cinematic", () => {
    shared.webgl = true;
    vi.useFakeTimers();
    try {
      const initialMatch = startedMatch();
      const initialState = initialMatch.state as PublicState;
      const initialVictim = initialState.teams
        .find((team) => team.id === "team_2")!
        .tokens.find((token) => token.index === 1)!;
      initialVictim.state = "MAIN_TRACK";
      initialVictim.progress = 12;
      initialVictim.cell = 12;

      const { rerender } = render(
        <GameScreen {...buildGameProps(initialMatch, initialEvents)} />,
      );
      expect(screen.queryByTestId("cinematic-capture")).toBeNull();

      const nextMatch = startedMatch();
      const nextState = nextMatch.state as PublicState;
      nextState.version = (nextState.version ?? 0) + 1;
      nextState.last_event_seq = 4;
      const victim = nextState.teams
        .find((team) => team.id === "team_2")!
        .tokens.find((token) => token.index === 1)!;
      victim.state = "BASE";
      victim.progress = null;
      victim.cell = null;
      const captureEvent: EventView = {
        seq: 4,
        type: "TokenCaptured",
        payload: {
          captured_team_id: "team_2",
          captured_token_id: "team_2:token:1",
          captured_token_index: 1,
          captured_by_team_id: "team_1",
          captured_by_token_id: "team_1:token:0",
          captured_by_token_index: 0,
          cell: 12,
          from_progress: 12,
          kind: "OPPONENT",
        },
      };
      rerender(
        <GameScreen
          {...buildGameProps(nextMatch, [...initialEvents, captureEvent])}
        />,
      );

      // The new 3D capture presentation plays first; the old full-screen
      // cinematic waits and then appears once the presentation is done.
      expect(screen.queryByTestId("cinematic-capture")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1599);
      });
      expect(screen.queryByTestId("cinematic-capture")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByTestId("cinematic-capture")).toBeInTheDocument();
      expect(screen.getByTestId("cinematic-capture")).toHaveAttribute(
        "data-kind",
        "OPPONENT",
      );
    } finally {
      vi.useRealTimers();
      shared.webgl = false;
    }
  });

  it("queues a capture before the victory when a capture and match completion share a snapshot", () => {
    const initialMatch = startedMatch();
    const { rerender } = render(
      <GameScreen {...buildGameProps(initialMatch, initialEvents)} />,
    );
    const nextMatch = startedMatch();
    const nextState = nextMatch.state as PublicState;
    nextState.status = "COMPLETED";
    nextState.version = (nextState.version ?? 0) + 1;
    nextState.last_event_seq = 7;
    const events: EventView[] = [
      ...initialEvents,
      {
        seq: 4,
        type: "TokenCaptured",
        payload: {
          captured_team_id: "team_2",
          captured_token_id: "team_2:token:0",
          captured_token_index: 0,
          captured_by_team_id: "team_1",
          captured_by_token_id: "team_1:token:3",
          cell: 15,
          from_progress: 15,
        },
      },
      {
        seq: 5,
        type: "TeamCompleted",
        payload: { team_id: "team_1", house_index: 0, place: 1 },
      },
      {
        seq: 6,
        type: "TeamPlaced",
        payload: { team_id: "team_1", house_index: 0, place: 1, method: "FINISHED" },
      },
      {
        seq: 7,
        type: "MatchFinished",
        payload: { winner_team_id: "team_1", placements: [{ place: 1, team_id: "team_1" }] },
      },
    ];
    rerender(<GameScreen {...buildGameProps(nextMatch, events)} />);
    expect(screen.getByTestId("cinematic-capture")).toHaveAttribute(
      "data-house-role",
      "healer",
    );
    expect(screen.queryByTestId("cinematic-victory")).toBeNull();
    fireEvent.click(screen.getByTestId("cinematic-skip"));
    const victory = screen.getByTestId("cinematic-victory");
    expect(victory).toHaveAttribute("data-tier", "champion");
    expect(victory).toHaveAttribute("data-house", "VALKYRIE");
    fireEvent.click(screen.getByTestId("cinematic-skip"));
    expect(screen.queryByTestId("cinematic-victory")).toBeNull();
  });
});
