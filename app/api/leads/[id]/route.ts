import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Lead from '@/models/Lead';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import Notification from '@/models/Notification';
import { syncMeetingToCalendar } from '@/lib/calendarSyncService';

type RouteParams = {
    params: Promise<{ id: string }>;
};

const ALLOWED_ROLES = [
    'Admin',
    'Lead',
    'Sales Person',
    'Member',
];

const ADMIN_EDIT_FIELDS = [
    'firstName',
    'lastName',
    'email',
    'phone',
    'company',
    'sourceUrl',
    'sourceType',
    'source',
    'assignedTo',
    'value',
    'status',
    'details',
];

function jsonError(error: string, status: number) {
    return NextResponse.json({ error }, { status });
}

function getLeadFilter(
    id: string,
    userId: string,
    role: string
) {
    if (role === 'Admin') {
        return { _id: id };
    }

    if (role === 'Lead') {
        return {
            _id: id,
            $or: [
                { assignedTo: userId },
                { 'meetings.hostId': userId },
            ],
        };
    }

    return {
        _id: id,
        assignedTo: userId,
    };
}

function isObject(value: unknown): value is Record<string, any> {
    return (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
    );
}

export async function GET(
    req: Request,
    { params }: RouteParams
) {
    try {
        const session = await getServerSession(authOptions);
        const user = session?.user as any;

        if (!user?.id) {
            return jsonError('Unauthorized', 401);
        }

        if (!ALLOWED_ROLES.includes(user.role)) {
            return jsonError('Forbidden', 403);
        }

        const { id } = await params;

        if (!mongoose.isValidObjectId(id)) {
            return jsonError('Invalid lead ID', 400);
        }

        await dbConnect();

        const filter = getLeadFilter(id, user.id, user.role);

        let lead;

        try {
            lead = await Lead.findOne(filter)
                .populate('assignedTo', 'name email')
                .populate('source', 'name')
                .populate('remarks.addedBy', 'name');
        } catch {
            lead = await Lead.findOne(filter)
                .populate('assignedTo', 'name email')
                .populate('source', 'name');
        }

        if (!lead) {
            return jsonError('Lead not found', 404);
        }

        return NextResponse.json({ lead });

    } catch (error) {
        console.error('Lead GET error:', error);
        return jsonError('Failed to fetch lead', 500);
    }
}

export async function PATCH(
    req: Request,
    { params }: RouteParams
) {
    try {
        const session = await getServerSession(authOptions);
        const user = session?.user as any;

        if (!user?.id) {
            return jsonError('Unauthorized', 401);
        }

        if (!ALLOWED_ROLES.includes(user.role)) {
            return jsonError('Forbidden', 403);
        }

        const { id } = await params;

        if (!mongoose.isValidObjectId(id)) {
            return jsonError('Invalid lead ID', 400);
        }

        const body = await req.json();

        if (!isObject(body) || !Object.keys(body).length) {
            return jsonError('Invalid request body', 400);
        }

        await dbConnect();

        const filter = getLeadFilter(id, user.id, user.role);
        const oldLead = await Lead.findOne(filter);

        if (!oldLead) {
            return jsonError('Lead not found', 404);
        }

        const actionFields = [
            'addRemark',
            'addMeeting',
            'updateMeeting',
        ];

        const requestedActions = actionFields.filter(
            field => Object.prototype.hasOwnProperty.call(body, field)
        );

        if (
            requestedActions.length > 1 ||
            (
                requestedActions.length === 1 &&
                Object.keys(body).length !== 1
            )
        ) {
            return jsonError('Invalid combined update', 400);
        }

        // Add remark
        if (requestedActions.includes('addRemark')) {
            const data = body.addRemark;

            if (
                !isObject(data) ||
                typeof data.note !== 'string' ||
                !data.note.trim()
            ) {
                return jsonError('Remark note is required', 400);
            }

            const remark = {
                note: data.note.trim(),
                method: data.method || 'Call',
                lastContactedDate: data.lastContactedDate || undefined,
                addedBy: user.id,
                addedByName: user.name,
            };

            const lead = await Lead.findOneAndUpdate(
                filter,
                { $push: { remarks: remark } },
                { new: true, runValidators: true }
            )
                .populate('assignedTo', 'name email')
                .populate('remarks.addedBy', 'name');

            if (!lead) {
                return jsonError('Lead not found', 404);
            }

            return NextResponse.json({ lead });
        }

        // Add meeting
        if (requestedActions.includes('addMeeting')) {
            const data = body.addMeeting;

            if (
                !isObject(data) ||
                typeof data.title !== 'string' ||
                !data.title.trim() ||
                typeof data.date !== 'string' ||
                Number.isNaN(new Date(data.date).getTime())
            ) {
                return jsonError('Invalid meeting details', 400);
            }

            if (
                data.hostId &&
                (
                    typeof data.hostId !== 'string' ||
                    !mongoose.isValidObjectId(data.hostId)
                )
            ) {
                return jsonError('Invalid meeting host', 400);
            }

            if (
                user.role === 'Admin' &&
                data.schedulerId &&
                (
                    typeof data.schedulerId !== 'string' ||
                    !mongoose.isValidObjectId(data.schedulerId)
                )
            ) {
                return jsonError('Invalid meeting scheduler', 400);
            }

            let meetingLink = data.link;

            if (!meetingLink) {
                const randomCode = Math.random()
                    .toString(36)
                    .substring(2, 11)
                    .match(/.{1,3}/g)
                    ?.join('-');

                meetingLink =
                    `https://meet.google.com/${randomCode || 'crm-meet-link'}`;
            }

            if (typeof meetingLink !== 'string') {
                return jsonError('Invalid meeting link', 400);
            }

            try {
                const parsedLink = new URL(meetingLink);

                if (!['https:', 'http:'].includes(parsedLink.protocol)) {
                    return jsonError('Invalid meeting link', 400);
                }
            } catch {
                return jsonError('Invalid meeting link', 400);
            }

            const meetingData = {
                title: data.title.trim(),
                date: new Date(data.date),
                link: meetingLink,
                status: 'Scheduled',
                notes: typeof data.notes === 'string'
                    ? data.notes
                    : undefined,
                hostId: data.hostId || undefined,
                schedulerId:
                    user.role === 'Admin'
                        ? data.schedulerId || user.id
                        : user.id,
            };

            const lead = await Lead.findOneAndUpdate(
                filter,
                { $push: { meetings: meetingData } },
                { new: true, runValidators: true }
            ).populate('assignedTo', 'name email');

            if (!lead) {
                return jsonError('Lead not found', 404);
            }

            // Preserve existing calendar synchronization.
            if (meetingData.hostId) {
                await syncMeetingToCalendar(
                    'google',
                    meetingData.hostId,
                    meetingData.title,
                    meetingData.date,
                    meetingLink
                );
            }

            return NextResponse.json({ lead });
        }

        // Update meeting status
        if (requestedActions.includes('updateMeeting')) {
            const data = body.updateMeeting;

            if (!isObject(data)) {
                return jsonError('Invalid meeting update', 400);
            }

            const { meetingId, status, notes } = data;

            const allowedStatuses = [
                'Scheduled',
                'Completed',
                'Rescheduled',
                'Cancelled',
            ];

            if (
                typeof meetingId !== 'string' ||
                !mongoose.isValidObjectId(meetingId) ||
                !allowedStatuses.includes(status)
            ) {
                return jsonError('Invalid meeting update', 400);
            }

            const updates: Record<string, any> = {
                'meetings.$.status': status,
            };

            if (notes !== undefined) {
                if (typeof notes !== 'string') {
                    return jsonError('Invalid meeting notes', 400);
                }

                updates['meetings.$.notes'] = notes;
            }

            const lead = await Lead.findOneAndUpdate(
                {
                    ...filter,
                    'meetings._id': meetingId,
                },
                { $set: updates },
                { new: true, runValidators: true }
            ).populate('assignedTo', 'name email');

            if (!lead) {
                return jsonError('Meeting or lead not found', 404);
            }

            return NextResponse.json({ lead });
        }

        // General field updates
        const allowedFields =
            user.role === 'Admin'
                ? ADMIN_EDIT_FIELDS
                : ['status'];

        const requestedFields = Object.keys(body);

        if (
            requestedFields.some(
                field => !allowedFields.includes(field)
            )
        ) {
            return jsonError('Unauthorized field update', 403);
        }

        const updates: Record<string, any> = {};

        for (const field of requestedFields) {
            updates[field] = body[field];
        }

        if (
            updates.assignedTo &&
            (
                typeof updates.assignedTo !== 'string' ||
                !mongoose.isValidObjectId(updates.assignedTo)
            )
        ) {
            return jsonError('Invalid assigned user', 400);
        }

        const isNewAssignment =
            updates.assignedTo &&
            String(oldLead.assignedTo) !== String(updates.assignedTo);

        const lead = await Lead.findOneAndUpdate(
            filter,
            { $set: updates },
            { new: true, runValidators: true }
        )
            .populate('assignedTo', 'name email')
            .populate('source', 'name');

        if (!lead) {
            return jsonError('Lead not found', 404);
        }

        // Assignment notification
        if (isNewAssignment) {
            await Notification.create({
                userId: updates.assignedTo,
                title: `New Lead Assigned: ${lead.firstName} ${lead.lastName}`,
                message: 'You have been assigned a new lead.',
                type: 'Lead',
                link: '/sales/leads',
            });
        }

        // Automated Proposal Sent follow-up
        if (
            updates.status === 'Proposal Sent' &&
            oldLead.status !== 'Proposal Sent'
        ) {
            const followUpDate = new Date();
            followUpDate.setDate(followUpDate.getDate() + 3);

            const systemRemark = {
                note: `[System Task] Proposal Sent. Follow up with the client on ${followUpDate.toLocaleDateString()}.`,
                method: 'Other',
                addedByName: 'System Automation',
            };

            await Lead.findByIdAndUpdate(
                id,
                { $push: { remarks: systemRemark } },
                { runValidators: true }
            );

            lead.remarks.push(systemRemark as any);

            if (lead.assignedTo) {
                await Notification.create({
                    userId:
                        lead.assignedTo._id || lead.assignedTo,
                    title: 'Follow-up Task Created',
                    message: `A follow-up task was auto-created for ${lead.firstName} ${lead.lastName} (Proposal Sent).`,
                    type: 'System',
                    link: `/sales/leads/${lead._id}`,
                });
            }
        }

        return NextResponse.json({ lead });

    } catch (error) {
        console.error('Lead PATCH error:', error);

        if (
            error instanceof mongoose.Error.ValidationError ||
            error instanceof mongoose.Error.CastError ||
            error instanceof SyntaxError
        ) {
            return jsonError('Invalid lead update', 400);
        }

        return jsonError('Failed to update lead', 500);
    }
}

export async function DELETE(
    req: Request,
    { params }: RouteParams
) {
    try {
        const session = await getServerSession(authOptions);
        const user = session?.user as any;

        if (!user?.id) {
            return jsonError('Unauthorized', 401);
        }

        if (user.role !== 'Admin') {
            return jsonError('Forbidden', 403);
        }

        const { id } = await params;

        if (!mongoose.isValidObjectId(id)) {
            return jsonError('Invalid lead ID', 400);
        }

        await dbConnect();

        const lead = await Lead.findByIdAndDelete(id);

        if (!lead) {
            return jsonError('Lead not found', 404);
        }

        return NextResponse.json({ success: true });

    } catch (error) {
        console.error('Lead DELETE error:', error);
        return jsonError('Failed to delete lead', 500);
    }
}