/** What the footer shows about the site owner. Pages that load the profile pass it to PublicLayout. */
export interface Owner {
  name: string;
  email: string | null;
  links: { label: string; url: string }[];
}

export function ownerFrom(profile: {
  email: string | null;
  links: { label: string; url: string }[];
  translation: { displayName: string } | null;
}): Owner | undefined {
  if (!profile.translation) return undefined;
  return { name: profile.translation.displayName, email: profile.email, links: profile.links };
}
