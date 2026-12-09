import { upsertContact } from "./simply360Client.js";

// Map a Zeffy donor onto a Simply360 Person record and upsert it.
// Zeffy contacts support upsert/PATCH semantics, and Simply360 matches on
// the stored Zeffy contact ID, so re-syncing the same donor updates the
// existing Person instead of creating a duplicate.
//
// The Zeffy contact ID is carried on the record itself (the team's
// "Zeffy contact ID" field) — that stored source ID is what makes every
// later sync, from webhooks or polling, land on the same Person.

export function donorToPerson(donor) {
  return {
    firstName: donor.firstName ?? "",
    lastName: donor.lastName ?? "",
    email: donor.email ?? null,
    // Field names follow the Zeffy fields on the Simply360 team schema.
    // If your team's field IDs differ, map them here — this function is
    // the single place where the donor shape is translated.
    zeffyContactId: donor.id,
  };
}

export async function syncDonor(config, donor) {
  if (!donor || !donor.id) {
    throw new Error("Cannot sync a donor without a Zeffy contact id.");
  }
  return upsertContact(config, donorToPerson(donor), donor.id);
}
