import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import dbConnect from '@/lib/db';
import User from '@/models/User';

const ALLOWED_ROLES = [
    'Admin',
    'Sales Person',
    'Lead',
    'Member',
];

export const authOptions: NextAuthOptions = {
    providers: [
        CredentialsProvider({
            name: 'Credentials',
            credentials: {
                accessCode: {
                    label: 'Access Code',
                    type: 'password',
                },
            },

            async authorize(credentials) {
                const accessCode = credentials?.accessCode;

                if (
                    !accessCode ||
                    typeof accessCode !== 'string' ||
                    !accessCode.trim() ||
                    Buffer.byteLength(accessCode, 'utf8') > 72
                ) {
                    throw new Error('Please provide a valid access code');
                }

                await dbConnect();

                const users = await User.find({
                    status: 'Active',
                    role: { $in: ALLOWED_ROLES },
                })
                    .select('name email role status +accessCode')
                    .lean();

                let matchedUser: (typeof users)[number] | null = null;

                for (const user of users) {
                    if (
                        typeof user.accessCode !== 'string' ||
                        !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(
                            user.accessCode
                        )
                    ) {
                        continue;
                    }

                    const isValid = await bcrypt.compare(
                        accessCode,
                        user.accessCode
                    );

                    if (isValid) {
                        if (matchedUser) {
                            throw new Error(
                                'Unable to authenticate. Please contact an admin.'
                            );
                        }

                        matchedUser = user;
                    }
                }

                if (!matchedUser) {
                    throw new Error(
                        'Invalid access code or inactive account.'
                    );
                }

                const userId = String(matchedUser._id);

                return {
                    id: userId,
                    name: matchedUser.name,
                    email: matchedUser.email,
                    role: matchedUser.role,
                    workspaceUserId: userId,
                };
            },
        }),
    ],

    callbacks: {
        async jwt({ token, user }) {
            if (user) {
                token.role = user.role;
                token.id = user.id;
                token.workspaceUserId =
                    user.workspaceUserId || user.id;
            }

            return token;
        },

        async session({ session, token }) {
            if (session?.user) {
                session.user.role = token.role as string;
                (session.user as any).id = token.id as string;
                session.user.workspaceUserId =
                    token.workspaceUserId as string;
            }

            return session;
        },
    },

    pages: {
        signIn: '/login',
    },

    session: {
        strategy: 'jwt',
    },

    secret: process.env.NEXTAUTH_SECRET,
};