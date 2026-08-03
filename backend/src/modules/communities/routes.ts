import type { FastifyPluginAsync } from "fastify";
import { ChatType, CommunityRole, JoinRequestStatus } from "@prisma/client";
import { z } from "zod";
import { badRequest, forbidden, notFound } from "../../lib/errors";
import { buildPaginationMeta, getPagination } from "../../lib/pagination";
import { assertPlatformFeatureEnabled } from "../../lib/platform-control";
import { relativeOrAbsoluteUrlSchema } from "../../lib/url";

const createCommunitySchema = z.object({
  name: z.string().min(3).max(120),
  description: z.string().max(500).optional(),
  coverImage: relativeOrAbsoluteUrlSchema.optional(),
});

const createGroupSchema = z.object({
  name: z.string().min(2).max(120),
  memberIds: z.array(z.string().uuid()).default([]),
});

const attachGroupSchema = z.object({
  chatId: z.string().uuid(),
  name: z.string().min(2).max(120).optional(),
});

const communityParamsSchema = z.object({
  id: z.string().uuid(),
});

function isCommunityAdmin(role: CommunityRole | null | undefined) {
  return role === "OWNER" || role === "ADMIN";
}

function buildGroupSummary(
  group: {
    id: string;
    name: string;
    createdAt: Date;
    chat: {
      id: string;
      members: Array<{ userId: string; role: "ADMIN" | "MEMBER" }>;
      joinRequests: Array<{ id: string; userId: string; status: JoinRequestStatus; createdAt: Date }>;
      messages: Array<{ content: string | null; createdAt: Date }>;
      _count: {
        members: number;
      };
    } | null;
  },
  viewerId: string,
) {
  const viewerMembership = group.chat?.members.find((member) => member.userId === viewerId) ?? null;
  const viewerRequest =
    group.chat?.joinRequests.find((request) => request.userId === viewerId && request.status === "PENDING") ?? null;

  return {
    id: group.id,
    name: group.name,
    chatId: group.chat?.id ?? null,
    memberCount: group.chat?._count.members ?? 0,
    lastMessage: group.chat?.messages[0]?.content ?? null,
    createdAt: group.createdAt,
    joined: Boolean(viewerMembership),
    role: viewerMembership?.role ?? null,
    requestStatus: viewerRequest?.status ?? null,
    pendingRequestCount: group.chat?.joinRequests.length ?? 0,
  };
}

function buildStandaloneGroupSummary(
  chat: {
    id: string;
    name: string | null;
    members: Array<{ userId: string; role: "ADMIN" | "MEMBER" }>;
    joinRequests: Array<{ id: string }>;
    messages: Array<{ content: string | null; createdAt: Date }>;
    _count: {
      members: number;
    };
  },
  viewerId: string,
) {
  const viewerMembership = chat.members.find((member) => member.userId === viewerId) ?? null;

  return {
    id: chat.id,
    name: chat.name?.trim() || "Untitled group",
    memberCount: chat._count.members,
    lastMessage: chat.messages[0]?.content ?? null,
    role: viewerMembership?.role ?? null,
    canAttach: viewerMembership?.role === "ADMIN",
    pendingRequestCount: viewerMembership?.role === "ADMIN" ? chat.joinRequests.length : 0,
  };
}

async function ensureCommunityAdmin(
  fastify: Parameters<FastifyPluginAsync>[0],
  communityId: string,
  userId: string,
) {
  const membership = await fastify.prisma.communityMember.findUnique({
    where: {
      communityId_userId: {
        communityId,
        userId,
      },
    },
  });

  if (!membership || !isCommunityAdmin(membership.role)) {
    throw forbidden("Only community admins can manage community groups.");
  }

  return membership;
}

const communitiesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/communities",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z
        .object({
          joinedOnly: z.enum(["true", "false"]).optional(),
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { page, limit, skip } = getPagination(query);
      const userId = request.authUser!.sub;
      const joinedOnly = query.joinedOnly === "true";

      const where = joinedOnly
        ? {
            OR: [
              {
                members: {
                  some: {
                    userId,
                  },
                },
              },
              {
                groups: {
                  some: {
                    chat: {
                      is: {
                        members: {
                          some: {
                            userId,
                          },
                        },
                      },
                    },
                  },
                },
              },
            ],
          }
        : undefined;

      const [items, total] = await Promise.all([
        fastify.prisma.community.findMany({
          where,
          include: {
            members: {
              where: {
                userId,
              },
              select: {
                role: true,
              },
            },
            groups: {
              include: {
                chat: {
                  include: {
                    members: {
                      select: {
                        userId: true,
                        role: true,
                      },
                    },
                    joinRequests: {
                      where: {
                        status: "PENDING",
                      },
                      select: {
                        id: true,
                        userId: true,
                        status: true,
                        createdAt: true,
                      },
                    },
                    messages: {
                      take: 1,
                      orderBy: { createdAt: "desc" },
                      select: {
                        content: true,
                        createdAt: true,
                      },
                    },
                    _count: {
                      select: {
                        members: true,
                      },
                    },
                  },
                },
              },
              orderBy: {
                createdAt: "asc",
              },
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        fastify.prisma.community.count({ where }),
      ]);

      return {
        items: items.map((community) => {
          const viewerRole = community.members[0]?.role ?? null;
          const uniqueMemberIds = new Set<string>();

          community.groups.forEach((group) => {
            group.chat?.members.forEach((member) => {
              uniqueMemberIds.add(member.userId);
            });
          });

          return {
            id: community.id,
            name: community.name,
            description: community.description,
            coverImage: community.coverImage,
            createdById: community.createdById,
            createdAt: community.createdAt,
            memberCount: uniqueMemberIds.size,
            groupCount: community.groups.length,
            role: viewerRole,
            viewerIsAdmin: isCommunityAdmin(viewerRole),
            groups: community.groups.map((group) => buildGroupSummary(group, userId)),
          };
        }),
        meta: buildPaginationMeta(total, page, limit),
      };
    },
  );

  fastify.get(
    "/communities/standalone-groups",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const query = z
        .object({
          page: z.string().optional(),
          limit: z.string().optional(),
        })
        .parse(request.query);
      const { limit, skip } = getPagination(query);
      const userId = request.authUser!.sub;

      const chats = await fastify.prisma.chat.findMany({
        where: {
          type: ChatType.GROUP,
          communityId: null,
          communityGroupId: null,
          members: {
            some: {
              userId,
            },
          },
        },
        include: {
          members: {
            select: {
              userId: true,
              role: true,
            },
          },
          joinRequests: {
            where: {
              status: "PENDING",
            },
            select: {
              id: true,
            },
          },
          messages: {
            take: 1,
            orderBy: {
              createdAt: "desc",
            },
            select: {
              content: true,
              createdAt: true,
            },
          },
          _count: {
            select: {
              members: true,
            },
          },
        },
        orderBy: {
          updatedAt: "desc",
        },
        skip,
        take: limit,
      });

      return {
        items: chats.map((chat) => buildStandaloneGroupSummary(chat, userId)),
      };
    },
  );

  fastify.post(
    "/communities",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const body = createCommunitySchema.parse(request.body);
      const userId = request.authUser!.sub;
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        "communities",
        "Community creation is temporarily unavailable.",
      );

      const community = await fastify.prisma.community.create({
        data: {
          name: body.name,
          description: body.description,
          coverImage: body.coverImage,
          createdById: userId,
          members: {
            create: {
              userId,
              role: "OWNER",
            },
          },
        },
      });

      return { community };
    },
  );

  fastify.post(
    "/communities/:id/join",
    {
      preHandler: fastify.authenticate,
    },
    async () => {
      throw badRequest("Communities do not have a direct join flow. Request access to one of the groups inside instead.");
    },
  );

  fastify.get(
    "/communities/:id/groups",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = communityParamsSchema.parse(request.params);
      const userId = request.authUser!.sub;

      const community = await fastify.prisma.community.findUnique({
        where: {
          id: params.id,
        },
        include: {
          groups: {
            include: {
              chat: {
                include: {
                  members: {
                    select: {
                      userId: true,
                      role: true,
                    },
                  },
                  joinRequests: {
                    where: {
                      status: "PENDING",
                    },
                    select: {
                      id: true,
                      userId: true,
                      status: true,
                      createdAt: true,
                    },
                  },
                  messages: {
                    take: 1,
                    orderBy: {
                      createdAt: "desc",
                    },
                    select: {
                      content: true,
                      createdAt: true,
                    },
                  },
                  _count: {
                    select: {
                      members: true,
                    },
                  },
                },
              },
            },
            orderBy: {
              createdAt: "asc",
            },
          },
        },
      });

      if (!community) {
        throw notFound("Community not found.");
      }

      return {
        items: community.groups.map((group) => buildGroupSummary(group, userId)),
      };
    },
  );

  fastify.get(
    "/communities/:id/attachable-groups",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = communityParamsSchema.parse(request.params);
      const userId = request.authUser!.sub;
      await ensureCommunityAdmin(fastify, params.id, userId);

      const chats = await fastify.prisma.chat.findMany({
        where: {
          type: ChatType.GROUP,
          communityId: null,
          communityGroupId: null,
          members: {
            some: {
              userId,
              role: "ADMIN",
            },
          },
        },
        include: {
          messages: {
            take: 1,
            orderBy: {
              createdAt: "desc",
            },
            select: {
              content: true,
              createdAt: true,
            },
          },
          _count: {
            select: {
              members: true,
            },
          },
        },
        orderBy: {
          updatedAt: "desc",
        },
      });

      return {
        items: chats.map((chat) => ({
          id: chat.id,
          name: chat.name ?? "Untitled group",
          memberCount: chat._count.members,
          lastMessage: chat.messages[0]?.content ?? null,
        })),
      };
    },
  );

  fastify.post(
    "/communities/:id/groups",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = communityParamsSchema.parse(request.params);
      const body = createGroupSchema.parse(request.body);
      const userId = request.authUser!.sub;
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        "communities",
        "Community group creation is temporarily unavailable.",
      );
      await ensureCommunityAdmin(fastify, params.id, userId);

      const uniqueMembers = Array.from(new Set(body.memberIds.filter((id) => id !== userId)));

      const group = await fastify.prisma.$transaction(async (tx) => {
        const createdGroup = await tx.communityGroup.create({
          data: {
            communityId: params.id,
            name: body.name,
          },
        });

        const chat = await tx.chat.create({
          data: {
            type: ChatType.GROUP,
            name: body.name,
            createdById: userId,
            communityId: params.id,
            communityGroupId: createdGroup.id,
          },
        });

        await tx.chatMember.createMany({
          data: [userId, ...uniqueMembers].map((memberId) => ({
            chatId: chat.id,
            userId: memberId,
            role: memberId === userId ? "ADMIN" : "MEMBER",
          })),
        });

        await tx.communityMember.createMany({
          data: [userId, ...uniqueMembers].map((memberId) => ({
            communityId: params.id,
            userId: memberId,
            role: memberId === userId ? "OWNER" : "MEMBER",
          })),
          skipDuplicates: true,
        });

        return {
          id: createdGroup.id,
          chatId: chat.id,
        };
      });

      return { group };
    },
  );

  fastify.post(
    "/communities/:id/groups/attach",
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const params = communityParamsSchema.parse(request.params);
      const body = attachGroupSchema.parse(request.body);
      const userId = request.authUser!.sub;
      await assertPlatformFeatureEnabled(
        fastify.prisma,
        "communities",
        "Community group changes are temporarily unavailable.",
      );
      await ensureCommunityAdmin(fastify, params.id, userId);

      const chat = await fastify.prisma.chat.findUnique({
        where: {
          id: body.chatId,
        },
        include: {
          members: {
            where: {
              userId,
            },
            select: {
              role: true,
            },
          },
        },
      });

      if (!chat) {
        throw notFound("Group chat not found.");
      }

      if (chat.type === ChatType.PRIVATE) {
        throw badRequest("Private chats cannot be attached to communities.");
      }

      if (chat.communityId || chat.communityGroupId) {
        throw badRequest("That group is already attached to a community.");
      }

      if (chat.members[0]?.role !== "ADMIN") {
        throw forbidden("Only group admins can attach an existing group to a community.");
      }

      const groupName = body.name?.trim() || chat.name?.trim();
      if (!groupName) {
        throw badRequest("That group needs a name before it can be attached to a community.");
      }

      const group = await fastify.prisma.$transaction(async (tx) => {
        const existingMembers = await tx.chatMember.findMany({
          where: {
            chatId: body.chatId,
          },
          select: {
            userId: true,
          },
        });
        const createdGroup = await tx.communityGroup.create({
          data: {
            communityId: params.id,
            name: groupName,
          },
        });

        await tx.chat.update({
          where: {
            id: body.chatId,
          },
          data: {
            type: ChatType.GROUP,
            name: groupName,
            communityId: params.id,
            communityGroupId: createdGroup.id,
          },
        });

        if (existingMembers.length > 0) {
          await tx.communityMember.createMany({
            data: existingMembers.map((member) => ({
              communityId: params.id,
              userId: member.userId,
              role: member.userId === userId ? "OWNER" : "MEMBER",
            })),
            skipDuplicates: true,
          });
        }

        return createdGroup;
      });

      return { group };
    },
  );
};

export default communitiesRoutes;
