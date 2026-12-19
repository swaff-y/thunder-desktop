import type { ActorRef, AvatarRef } from "..";

type AvatarType = "actor" | "tag" | "franchise" | "movie" | "series";

export function avatarRef(
  type: AvatarType,
  id: string,
  name: string,
  overrides: Partial<AvatarRef> = {}
): AvatarRef {
  return { id, name, url: null, imageKey: `${id}_${type}`, imageVersion: 1, ...overrides };
}

export function actorRef(id: string, name: string, overrides: Partial<ActorRef> = {}): ActorRef {
  return { ...avatarRef("actor", id, name), gender: null, nationality: null, ...overrides };
}
