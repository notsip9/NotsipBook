import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../backend/src/lib/security";
import { defaultNotificationPreferences, defaultPrivacySettings } from "../backend/src/lib/users";
import { clearDatabase } from "./clear-database";

const prisma = new PrismaClient();

async function main() {
  await clearDatabase(prisma);

  const passwordHash = await hashPassword("NotsipBook123!");
  const transferPinHash = await hashPassword("123456");
  const verifiedAt = new Date();

  const [demo, sarah, mike] = await Promise.all(
    [
      {
        username: "demo",
        bio: "QA baseline account",
        role: "ADMIN" as const,
        accountType: "CLINICIAN" as const,
        verificationStatus: "APPROVED" as const,
        verifiedAt,
        verifiedCredentialSummary: "Verified clinician reviewer",
      },
      {
        username: "sarah",
        bio: "Second QA account",
        role: "USER" as const,
        accountType: "STUDENT" as const,
        verificationStatus: "PENDING" as const,
        verifiedAt: null,
        verifiedCredentialSummary: null,
      },
      {
        username: "mike",
        bio: "Spare clean account",
        role: "USER" as const,
        accountType: null,
        verificationStatus: "UNVERIFIED" as const,
        verifiedAt: null,
        verifiedCredentialSummary: null,
      },
    ].map(({ username, bio, role, accountType, verificationStatus, verifiedAt, verifiedCredentialSummary }) =>
      prisma.user.create({
        data: {
          username,
          email: `${username}@notsip.book`,
          passwordHash,
          bio,
          role,
          accountType,
          verificationStatus,
          verifiedAt,
          verifiedCredentialSummary,
          isOnline: false,
          profilePictureUrl: `https://api.dicebear.com/9.x/adventurer/svg?seed=${username}`,
          coverPhotoUrl: `https://picsum.photos/seed/${username}-cover/1200/400`,
          privacySettings: defaultPrivacySettings,
          notificationPreferences: defaultNotificationPreferences,
        },
      }),
    ),
  );

  await prisma.verificationApplication.create({
    data: {
      userId: sarah.id,
      applicantType: "STUDENT",
      status: "PENDING",
      countryCode: "RW",
      fullName: "Sarah QA",
      institutionName: "Notsip Medical School",
      institutionType: "MEDICAL_SCHOOL",
      studentId: "QA-STU-001",
      programName: "Bachelor of Medicine",
      applicantNote: "QA seeded pending student verification.",
      documents: {
        create: [
          {
            documentType: "STUDENT_ID",
            label: "Seeded student ID",
            url: "/storage/seed/qa-student-id.txt",
          },
        ],
      },
    },
  });

  await prisma.friendship.create({
    data: {
      requesterId: demo.id,
      receiverId: sarah.id,
      status: "ACCEPTED",
    },
  });

  await prisma.follow.create({
    data: {
      followerId: demo.id,
      followingId: sarah.id,
    },
  });

  await prisma.chat.create({
    data: {
      type: "PRIVATE",
      createdById: demo.id,
      members: {
        create: [
          { userId: demo.id, role: "ADMIN" },
          { userId: sarah.id, role: "MEMBER" },
        ],
      },
    },
  });

  await prisma.walletAccount.createMany({
    data: [
      { userId: demo.id, balanceNotsip: "1500.00", transferPinHash, transferPinSetAt: new Date() },
      { userId: sarah.id, balanceNotsip: "900.00", transferPinHash, transferPinSetAt: new Date() },
      { userId: mike.id, balanceNotsip: "450.00", transferPinHash, transferPinSetAt: new Date() },
    ],
  });

  const qaCommunity = await prisma.community.create({
    data: {
      name: "QA Circle",
      description: "Minimal community container for clean group-access testing.",
      createdById: demo.id,
      members: {
        create: [{ userId: demo.id, role: "OWNER" }],
      },
    },
  });

  const qaCommunityGroup = await prisma.communityGroup.create({
    data: {
      communityId: qaCommunity.id,
      name: "Roadmap",
    },
  });

  const qaCommunityChat = await prisma.chat.create({
    data: {
      type: "GROUP",
      name: "Roadmap",
      createdById: demo.id,
      communityId: qaCommunity.id,
      communityGroupId: qaCommunityGroup.id,
      members: {
        create: [
          { userId: demo.id, role: "ADMIN" },
          { userId: sarah.id, role: "MEMBER" },
        ],
      },
    },
  });

  await prisma.chatJoinRequest.create({
    data: {
      chatId: qaCommunityChat.id,
      userId: mike.id,
    },
  });

  await prisma.chat.create({
    data: {
      type: "GROUP",
      name: "Field Notes",
      createdById: demo.id,
      members: {
        create: [
          { userId: demo.id, role: "ADMIN" },
          { userId: mike.id, role: "MEMBER" },
        ],
      },
    },
  });

  await prisma.post.create({
    data: {
      userId: sarah.id,
      caption: "Minimal QA post for feed, follow, comments, and media checks.",
      mediaUrl: "https://picsum.photos/seed/notsip-qa-post/1080/1350",
      mediaType: "IMAGE",
      visibility: "PUBLIC",
    },
  });

  await prisma.reel.create({
    data: {
      userId: sarah.id,
      videoUrl: "https://www.w3schools.com/html/mov_bbb.mp4",
      caption: "Minimal QA reel for follow, playback, and swipe checks.",
      music: "QA Loop",
      visibility: "PUBLIC",
    },
  });

  console.log("QA seed ready.");
  console.log("demo@notsip.book / NotsipBook123!");
  console.log("sarah@notsip.book / NotsipBook123!");
  console.log("mike@notsip.book / NotsipBook123!");
  console.log("Wallet transfer PIN for QA users: 123456");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
