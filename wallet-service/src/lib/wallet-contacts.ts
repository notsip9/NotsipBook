import { Prisma, type PrismaClient } from "@prisma/client";
import { badRequest, notFound } from "../../../backend/src/lib/errors";

type PrismaLike = PrismaClient | Prisma.TransactionClient;

export const MAX_WALLET_CONTACTS = 200;
const ADDRESS_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,30}[a-z0-9])?$/;
const HANDLE_DOMAIN = "@notsip.book";

/**
 * Normalize a NotsipBook address for the address book or a P2P send.
 * Accepts `username`, `@username`, or `username@notsip.book`. The `.book`
 * handle is an in-app routing label, never an email mailbox.
 */
export function normalizeWalletAddress(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    throw badRequest("Enter a NotsipBook username or handle.");
  }
  const local = (trimmed.endsWith(HANDLE_DOMAIN)
    ? trimmed.slice(0, -HANDLE_DOMAIN.length)
    : trimmed
  ).replace(/^@+/, "");

  if (local.length < 3 || local.length > 32 || !ADDRESS_PATTERN.test(local)) {
    throw badRequest(
      "Enter a valid NotsipBook username or handle (letters, numbers, dots, underscores, hyphens).",
    );
  }
  return local;
}

export function formatWalletHandle(username: string): string {
  return `${username.toLowerCase()}${HANDLE_DOMAIN}`;
}

function serializeContact(
  contact: {
    id: string;
    label: string;
    addressType: string;
    addressValue: string;
    note: string | null;
    createdAt: Date;
    updatedAt: Date;
  },
  user: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
    status: string;
  } | null,
) {
  return {
    id: contact.id,
    label: contact.label,
    addressType: contact.addressType,
    addressValue: contact.addressValue,
    handle: formatWalletHandle(contact.addressValue),
    note: contact.note,
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
    profile: user
      ? {
          id: user.id,
          username: user.username,
          profilePictureUrl: user.profilePictureUrl,
          status: user.status,
        }
      : null,
  };
}

export async function listWalletContacts(prisma: PrismaLike, ownerId: string) {
  const contacts = await prisma.walletContact.findMany({
    where: { ownerId },
    orderBy: [{ label: "asc" }, { createdAt: "desc" }],
  });
  if (contacts.length === 0) {
    return [];
  }

  const users = await prisma.user.findMany({
    where: { username: { in: contacts.map((contact) => contact.addressValue) } },
    select: { id: true, username: true, profilePictureUrl: true, status: true },
  });
  const byUsername = new Map(users.map((user) => [user.username, user]));

  return contacts.map((contact) =>
    serializeContact(contact, byUsername.get(contact.addressValue) ?? null),
  );
}

export async function upsertWalletContact(
  prisma: PrismaClient,
  input: {
    ownerId: string;
    ownerUsername?: string | null;
    label: string;
    address: string;
    note?: string | null;
  },
) {
  const label = input.label.trim();
  if (label.length < 1 || label.length > 60) {
    throw badRequest("Contact label must be between 1 and 60 characters.");
  }
  const note = input.note?.trim().slice(0, 300) || null;
  const addressValue = normalizeWalletAddress(input.address);

  if (input.ownerUsername && addressValue === input.ownerUsername.toLowerCase()) {
    throw badRequest("You cannot save your own handle as a contact.");
  }

  const existing = await prisma.walletContact.findUnique({
    where: { ownerId_addressValue: { ownerId: input.ownerId, addressValue } },
  });

  if (!existing) {
    const count = await prisma.walletContact.count({ where: { ownerId: input.ownerId } });
    if (count >= MAX_WALLET_CONTACTS) {
      throw badRequest(`Your address book is limited to ${MAX_WALLET_CONTACTS} contacts.`);
    }
  }

  const contact = existing
    ? await prisma.walletContact.update({
        where: { id: existing.id },
        data: { label, note },
      })
    : await prisma.walletContact.create({
        data: {
          ownerId: input.ownerId,
          label,
          addressType: "USERNAME",
          addressValue,
          note,
        },
      });

  const user = await prisma.user.findUnique({
    where: { username: addressValue },
    select: { id: true, username: true, profilePictureUrl: true, status: true },
  });

  return serializeContact(contact, user);
}

export async function deleteWalletContact(
  prisma: PrismaClient,
  input: { ownerId: string; contactId: string },
) {
  const deleted = await prisma.walletContact.deleteMany({
    where: { id: input.contactId, ownerId: input.ownerId },
  });
  if (deleted.count === 0) {
    throw notFound("Contact not found.");
  }
  return { deleted: true };
}
