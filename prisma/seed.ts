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

  const seedUsers = [
    {
      username: "demo",
      bio: "Internal admin",
      isOnline: true,
      accountType: "CLINICIAN" as const,
      verificationStatus: "APPROVED" as const,
      verifiedAt,
      verifiedCredentialSummary: "Verified clinician reviewer",
    },
    {
      username: "sarah",
      bio: "Product lead",
      isOnline: true,
      accountType: "CLINICIAN" as const,
      verificationStatus: "APPROVED" as const,
      verifiedAt,
      verifiedCredentialSummary: "Verified clinical operations lead",
    },
    {
      username: "mike",
      bio: "Backend engineer",
      isOnline: true,
      accountType: "STUDENT" as const,
      verificationStatus: "PENDING" as const,
      verifiedAt: null,
      verifiedCredentialSummary: null,
    },
    {
      username: "emily",
      bio: "Design systems",
      isOnline: false,
      accountType: null,
      verificationStatus: "UNVERIFIED" as const,
      verifiedAt: null,
      verifiedCredentialSummary: null,
    },
    {
      username: "alex",
      bio: "Operations",
      isOnline: false,
      accountType: null,
      verificationStatus: "UNVERIFIED" as const,
      verifiedAt: null,
      verifiedCredentialSummary: null,
    },
    {
      username: "jessica",
      bio: "Community manager",
      isOnline: true,
      accountType: "INSTITUTION_STAFF" as const,
      verificationStatus: "NEEDS_MORE_INFO" as const,
      verifiedAt: null,
      verifiedCredentialSummary: null,
    },
  ] as const;

  const users = await Promise.all(
    seedUsers.map(({ username, bio, isOnline, accountType, verificationStatus, verifiedAt, verifiedCredentialSummary }, index) =>
      prisma.user.create({
        data: {
          username,
          email: `${username}@notsip.book`,
          passwordHash,
          bio,
          accountType,
          verificationStatus,
          verifiedAt,
          verifiedCredentialSummary,
          isOnline,
          lastActive: new Date(),
          lastLogin: index === 0 ? new Date() : null,
          profilePictureUrl: `https://api.dicebear.com/9.x/adventurer/svg?seed=${username}`,
          coverPhotoUrl: `https://picsum.photos/seed/${username}/1200/400`,
          privacySettings: defaultPrivacySettings,
          notificationPreferences: defaultNotificationPreferences,
          role: username === "demo" ? "ADMIN" : "USER",
        },
      }),
    ),
  );

  const [demo, sarah, mike, emily, alex, jessica] = users;

  await Promise.all([
    prisma.verificationApplication.create({
      data: {
        userId: mike.id,
        applicantType: "STUDENT",
        status: "PENDING",
        countryCode: "RW",
        fullName: "Mike Demo",
        institutionName: "Notsip Medical School",
        institutionType: "MEDICAL_SCHOOL",
        studentId: "MED-DEMO-002",
        programName: "Biomedical Informatics",
        applicantNote: "Seeded pending application for reviewer testing.",
        documents: {
          create: [
            {
              documentType: "STUDENT_ID",
              label: "Student ID",
              url: "/storage/seed/mike-student-id.txt",
            },
          ],
        },
      },
    }),
    prisma.verificationApplication.create({
      data: {
        userId: jessica.id,
        applicantType: "INSTITUTION_STAFF",
        status: "NEEDS_MORE_INFO",
        countryCode: "RW",
        fullName: "Jessica Demo",
        institutionName: "NotsipBook HQ",
        institutionType: "HOSPITAL",
        applicantNote: "Seeded application that needs an employment letter.",
        reviewerNote: "Please attach an official employment letter.",
        reviewedAt: new Date(),
        reviewedById: demo.id,
        documents: {
          create: [
            {
              documentType: "OTHER",
              label: "Initial profile note",
              url: "/storage/seed/jessica-note.txt",
            },
          ],
        },
      },
    }),
  ]);

  await prisma.walletAccount.createMany({
    data: [
      { userId: demo.id, balanceNotsip: "2500.00", transferPinHash, transferPinSetAt: new Date() },
      { userId: sarah.id, balanceNotsip: "1800.00", transferPinHash, transferPinSetAt: new Date() },
      { userId: mike.id, balanceNotsip: "1100.00", transferPinHash, transferPinSetAt: new Date() },
      { userId: emily.id, balanceNotsip: "760.00", transferPinHash, transferPinSetAt: new Date() },
      { userId: alex.id, balanceNotsip: "540.00", transferPinHash, transferPinSetAt: new Date() },
      { userId: jessica.id, balanceNotsip: "980.00", transferPinHash, transferPinSetAt: new Date() },
    ],
  });

  await prisma.friendship.createMany({
    data: [
      { requesterId: demo.id, receiverId: sarah.id, status: "ACCEPTED" },
      { requesterId: demo.id, receiverId: mike.id, status: "ACCEPTED" },
      { requesterId: emily.id, receiverId: demo.id, status: "PENDING" },
      { requesterId: alex.id, receiverId: demo.id, status: "PENDING" },
    ],
  });

  await prisma.follow.createMany({
    data: [
      { followerId: sarah.id, followingId: demo.id },
      { followerId: mike.id, followingId: demo.id },
      { followerId: demo.id, followingId: jessica.id },
      { followerId: demo.id, followingId: sarah.id },
    ],
  });

  const community = await prisma.community.create({
    data: {
      name: "NotsipBook HQ",
      description: "Internal product, engineering, and support coordination.",
      createdById: demo.id,
      coverImage: "https://picsum.photos/seed/notsiphq/800/800",
      members: {
        create: [
          { userId: demo.id, role: "OWNER" },
          { userId: sarah.id, role: "ADMIN" },
        ],
      },
    },
  });

  const generalGroup = await prisma.communityGroup.create({
    data: {
      communityId: community.id,
      name: "General",
    },
  });

  const launchesGroup = await prisma.communityGroup.create({
    data: {
      communityId: community.id,
      name: "Launches",
    },
  });

  const generalChat = await prisma.chat.create({
    data: {
      type: "GROUP",
      name: "General",
      createdById: demo.id,
      communityId: community.id,
      communityGroupId: generalGroup.id,
    },
  });

  const launchesChat = await prisma.chat.create({
    data: {
      type: "GROUP",
      name: "Launches",
      createdById: demo.id,
      communityId: community.id,
      communityGroupId: launchesGroup.id,
    },
  });

  await prisma.chatMember.createMany({
    data: [
      { chatId: generalChat.id, userId: demo.id, role: "ADMIN" },
      { chatId: generalChat.id, userId: sarah.id, role: "ADMIN" },
      { chatId: generalChat.id, userId: mike.id, role: "MEMBER" },
      { chatId: generalChat.id, userId: jessica.id, role: "MEMBER" },
      { chatId: launchesChat.id, userId: demo.id, role: "ADMIN" },
      { chatId: launchesChat.id, userId: sarah.id, role: "ADMIN" },
      { chatId: launchesChat.id, userId: jessica.id, role: "MEMBER" },
    ],
  });

  await prisma.chatMember.update({
    where: {
      chatId_userId: {
        chatId: generalChat.id,
        userId: demo.id,
      },
    },
    data: {
      pinnedAt: new Date(),
    },
  });

  const privateChat = await prisma.chat.create({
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

  const standaloneGroup = await prisma.chat.create({
    data: {
      type: "GROUP",
      name: "Field Ops",
      createdById: demo.id,
      members: {
        create: [
          { userId: demo.id, role: "ADMIN" },
          { userId: alex.id, role: "MEMBER" },
        ],
      },
    },
  });

  await prisma.chatMember.update({
    where: {
      chatId_userId: {
        chatId: privateChat.id,
        userId: demo.id,
      },
    },
    data: {
      mutedAt: new Date(),
    },
  });

  const privateMessage1 = await prisma.message.create({
    data: {
      chatId: privateChat.id,
      senderId: sarah.id,
      type: "TEXT",
      content: "The launch checklist is ready for review.",
      reads: {
        create: [{ userId: sarah.id }, { userId: demo.id }],
      },
    },
  });

  const privateMessage2 = await prisma.message.create({
    data: {
      chatId: privateChat.id,
      senderId: demo.id,
      type: "TEXT",
      content: "Perfect. I will approve it after standup.",
      replyToId: privateMessage1.id,
      reads: {
        create: [{ userId: demo.id }],
      },
    },
  });

  await prisma.message.create({
    data: {
      chatId: privateChat.id,
      senderId: demo.id,
      type: "SYSTEM",
      content: "Outgoing video call",
      metadata: {
        eventType: "call",
        callType: "VIDEO",
        callStatus: "COMPLETED",
        direction: "outgoing",
        durationSeconds: 201,
      },
      reads: {
        create: [{ userId: demo.id }],
      },
    },
  });

  const generalMessage = await prisma.message.create({
    data: {
      chatId: generalChat.id,
      senderId: mike.id,
      type: "TEXT",
      content: "Realtime messaging is now running on Socket.IO.",
      reads: {
        create: [{ userId: mike.id }],
      },
    },
  });

  await prisma.message.create({
    data: {
      chatId: launchesChat.id,
      senderId: jessica.id,
      type: "TEXT",
      content: "Story and reels moderation checklist updated.",
      reads: {
        create: [{ userId: jessica.id }],
      },
    },
  });

  await prisma.messageStar.create({
    data: {
      messageId: generalMessage.id,
      userId: demo.id,
    },
  });

  await prisma.hiddenMessage.create({
    data: {
      messageId: privateMessage2.id,
      userId: sarah.id,
    },
  });

  await prisma.chat.update({
    where: { id: privateChat.id },
    data: { lastMessageAt: new Date() },
  });
  await prisma.chat.update({
    where: { id: generalChat.id },
    data: { lastMessageAt: new Date() },
  });
  await prisma.chat.update({
    where: { id: launchesChat.id },
    data: { lastMessageAt: new Date() },
  });
  await prisma.chat.update({
    where: { id: standaloneGroup.id },
    data: { lastMessageAt: new Date() },
  });

  const posts = await Promise.all([
    prisma.post.create({
      data: {
        userId: sarah.id,
        caption: "Launch prep is on track. Shipping the internal beta this week.",
        mediaUrl: "https://picsum.photos/seed/post1/900/900",
        mediaType: "IMAGE",
      },
    }),
    prisma.post.create({
      data: {
        userId: mike.id,
        caption: "Socket event fanout is wired for messages, notifications, and calls.",
        mediaType: "TEXT",
      },
    }),
    prisma.post.create({
      data: {
        userId: demo.id,
        caption: "Internal identity is now locked to @notsip.book accounts only.",
        mediaType: "TEXT",
      },
    }),
  ]);

  await prisma.postLike.createMany({
    data: [
      { postId: posts[0].id, userId: demo.id },
      { postId: posts[0].id, userId: mike.id },
      { postId: posts[2].id, userId: sarah.id },
    ],
  });

  await prisma.postComment.createMany({
    data: [
      { postId: posts[0].id, userId: demo.id, content: "Looks good. Keep the rollout staged." },
      { postId: posts[2].id, userId: jessica.id, content: "This makes onboarding much cleaner." },
    ],
  });

  await prisma.reel.createMany({
    data: [
      {
        userId: jessica.id,
        videoUrl: "https://www.w3schools.com/html/mov_bbb.mp4",
        caption: "Quick walkthrough of the community moderation queue.",
        music: "Internal Demo Loop",
      },
      {
        userId: demo.id,
        videoUrl: "https://www.w3schools.com/html/movie.mp4",
        caption: "Backend smoke test reel from the LAN deployment rack.",
        music: "Machine Room",
      },
    ],
  });

  await prisma.update.createMany({
    data: [
      {
        userId: sarah.id,
        mediaUrl: "https://picsum.photos/seed/story1/720/1280",
        caption: "Sprint board cleaned up.",
        expiresAt: new Date(Date.now() + 20 * 60 * 60 * 1000),
      },
      {
        userId: mike.id,
        mediaUrl: "https://picsum.photos/seed/story2/720/1280",
        caption: "Database migrations are green.",
        expiresAt: new Date(Date.now() + 22 * 60 * 60 * 1000),
      },
    ],
  });

  await prisma.call.createMany({
    data: [
      {
        callerId: demo.id,
        receiverId: sarah.id,
        callType: "VIDEO",
        status: "COMPLETED",
        startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        endedAt: new Date(Date.now() - 90 * 60 * 1000),
      },
      {
        callerId: mike.id,
        receiverId: demo.id,
        callType: "VOICE",
        status: "MISSED",
        startedAt: new Date(Date.now() - 5 * 60 * 60 * 1000),
      },
    ],
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: demo.id,
        actorId: emily.id,
        type: "FRIEND_REQUEST",
        data: { requesterId: emily.id },
      },
      {
        userId: demo.id,
        actorId: sarah.id,
        type: "POST_LIKE",
        data: { postId: posts[2].id },
      },
      {
        userId: demo.id,
        actorId: mike.id,
        type: "MESSAGE",
        data: { chatId: generalChat.id },
      },
    ],
  });

  console.log("Seeded demo credentials: demo@notsip.book / NotsipBook123!");
  console.log("Wallet transfer PIN for seeded users: 123456");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
