'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    UserCheck,
    CalendarCheck,
    AlertTriangle,
    Bell,
    TrendingUp,
    FolderKanban,
    RefreshCw,
    Users,
    ExternalLink,
} from 'lucide-react';

interface DashboardNotification {
    id: string;
    title: string;
    message: string;
    type: 'info' | 'lead' | 'meeting';
    read: boolean;
    link?: string | null;
    createdAt: string;
    time: string;
}

interface MyDayData {
    role: 'Admin' | 'Sales Person' | 'Lead' | 'Member';
    activeLeads?: any[];
    todayMeetings?: any[];
    assignedToday?: any[];
    stats: any;
    notifications: DashboardNotification[];
}

const STATUS_CONFIG: Record<
    string,
    { bg: string; text: string; border: string }
> = {
    'New': {
        bg: 'bg-blue-50',
        text: 'text-blue-700',
        border: 'border-blue-100',
    },
    'Contacted': {
        bg: 'bg-purple-50',
        text: 'text-purple-700',
        border: 'border-purple-100',
    },
    'In Progress': {
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        border: 'border-amber-100',
    },
    'Needs Analysis': {
        bg: 'bg-indigo-50',
        text: 'text-indigo-700',
        border: 'border-indigo-100',
    },
    'Proposal Sent': {
        bg: 'bg-orange-50',
        text: 'text-orange-700',
        border: 'border-orange-100',
    },
    'Qualified': {
        bg: 'bg-teal-50',
        text: 'text-teal-700',
        border: 'border-teal-100',
    },
    'Won': {
        bg: 'bg-emerald-50',
        text: 'text-emerald-700',
        border: 'border-emerald-100',
    },
    'Lost': {
        bg: 'bg-red-50',
        text: 'text-red-700',
        border: 'border-red-100',
    },
    'Closed': {
        bg: 'bg-gray-100',
        text: 'text-gray-600',
        border: 'border-gray-200',
    },
};

function getSafeMeetingLink(link?: string) {
    if (!link) return null;

    try {
        const value = link.trim();

        if (!value) return null;

        const url = new URL(
            /^[a-z][a-z0-9+.-]*:/i.test(value)
                ? value
                : `https://${value}`
        );

        if (!['http:', 'https:'].includes(url.protocol)) {
            return null;
        }

        return url.href;
    } catch {
        return null;
    }
}

export default function SalesDashboardPage() {
    const [data, setData] = useState<MyDayData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [activeTab, setActiveTab] = useState<
        'all' | 'info' | 'lead' | 'meeting'
    >('all');

    const fetchData = useCallback(async () => {
        setLoading(true);
        setError('');

        try {
            const res = await fetch('/api/sales/my-day', {
                cache: 'no-store',
            });

            if (!res.ok) {
                throw new Error('Unable to load your dashboard.');
            }

            const json = await res.json();
            setData(json);
        } catch (err) {
            console.error('Sales my-day error:', err);
            setError('Unable to load your dashboard. Please try again.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    if (loading) {
        return (
            <div className="flex h-full items-center justify-center min-h-[60vh]">
                <div className="flex flex-col items-center gap-4">
                    <div className="h-12 w-12 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
                    <p className="text-sm font-semibold text-gray-400">
                        Loading your dashboard...
                    </p>
                </div>
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center">
                <div className="flex flex-col items-center gap-4 text-center">
                    <AlertTriangle className="h-10 w-10 text-amber-500" />

                    <p className="text-sm font-semibold text-gray-600">
                        {error || 'Dashboard data is unavailable.'}
                    </p>

                    <button
                        onClick={fetchData}
                        className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                    >
                        Try Again
                    </button>
                </div>
            </div>
        );
    }

    const now = new Date();

    const dayGreeting =
        now.getHours() < 12
            ? 'Good morning'
            : now.getHours() < 17
                ? 'Good afternoon'
                : 'Good evening';

    const dateStr = now.toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });

    const visibleNotifs = (data.notifications || []).filter(
        (notification) =>
            !notification.read &&
            (
                activeTab === 'all' ||
                notification.type === activeTab
            )
    );

    const renderAdminDashboard = () => (
        <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <StatCard
                    label="Total Assigned"
                    value={data.stats.totalAssigned}
                    icon={Users}
                    color="text-blue-600"
                    bg="bg-blue-50"
                />

                <StatCard
                    label="Unassigned Leads"
                    value={data.stats.unassigned}
                    icon={AlertTriangle}
                    color="text-amber-600"
                    bg="bg-amber-50"
                />

                <StatCard
                    label="Total Converted"
                    value={data.stats.convertedLeads}
                    icon={TrendingUp}
                    color="text-emerald-600"
                    bg="bg-emerald-50"
                />
            </div>

            <LeadList
                title="Recent Active Leads"
                leads={data.activeLeads || []}
            />
        </div>
    );

    const renderLeadDashboard = () => (
        <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <StatCard
                    label="My Meetings Today"
                    value={data.stats.meetingsToday}
                    icon={CalendarCheck}
                    color="text-purple-600"
                    bg="bg-purple-50"
                />
            </div>

            <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-7 py-5 border-b border-gray-50 flex items-center gap-2">
                    <CalendarCheck className="h-5 w-5 text-purple-600" />

                    <div>
                        <h2 className="text-sm font-black text-gray-900">
                            Meetings Today
                        </h2>

                        <p className="text-xs text-gray-400 font-medium">
                            {(data.todayMeetings || []).length} scheduled
                        </p>
                    </div>
                </div>

                {(data.todayMeetings || []).length === 0 ? (
                    <div className="py-10 flex flex-col items-center gap-3">
                        <CalendarCheck className="h-10 w-10 text-gray-200" />

                        <p className="text-sm font-medium text-gray-400">
                            No meetings scheduled for today
                        </p>
                    </div>
                ) : (
                    <div className="divide-y divide-gray-50">
                        {data.todayMeetings?.map((meeting: any) => {
                            const meetingLink = getSafeMeetingLink(
                                meeting.link
                            );

                            return (
                                <div
                                    key={`${meeting.leadId}-${meeting._id}`}
                                    className="px-7 py-4 flex items-start justify-between gap-4"
                                >
                                    <div className="flex items-start gap-3 flex-1 min-w-0">
                                        <div className="h-9 w-9 rounded-xl bg-purple-50 flex items-center justify-center shrink-0">
                                            <CalendarCheck className="h-4 w-4 text-purple-600" />
                                        </div>

                                        <div className="flex-1 pr-4">
                                            <p className="text-sm font-bold text-gray-900">
                                                {meeting.title}
                                            </p>

                                            <p className="text-xs text-gray-400 font-medium mt-0.5 mb-1">
                                                with {meeting.leadName}
                                            </p>

                                            {meeting.notes && (
                                                <div className="mt-2 bg-gray-50/50 rounded-lg p-2.5 border border-gray-100/50">
                                                    <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-wrap">
                                                        {meeting.notes}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="text-right flex flex-col items-end gap-2.5 shrink-0">
                                        <p className="text-xs font-black text-purple-600 bg-purple-50 px-2.5 py-1 rounded-lg">
                                            {new Date(
                                                meeting.date
                                            ).toLocaleTimeString('en-IN', {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                            })}
                                        </p>

                                        {meetingLink && (
                                            <a
                                                href={meetingLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 text-white rounded-lg text-xs font-bold hover:bg-purple-700 transition-colors shadow-sm cursor-pointer"
                                            >
                                                Join Meeting
                                                <ExternalLink className="h-3.5 w-3.5" />
                                            </a>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );

    const renderMemberDashboard = () => (
        <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <StatCard
                    label="New Leads Today"
                    value={data.stats.leadsToday}
                    icon={UserCheck}
                    color="text-blue-600"
                    bg="bg-blue-50"
                />

                <StatCard
                    label="Total Assigned"
                    value={data.stats.totalAssigned}
                    icon={FolderKanban}
                    color="text-purple-600"
                    bg="bg-purple-50"
                />

                <StatCard
                    label="My Conversions"
                    value={data.stats.convertedLeads}
                    icon={TrendingUp}
                    color="text-emerald-600"
                    bg="bg-emerald-50"
                />
            </div>

            <LeadList
                title="New Assigned Leads Today"
                leads={data.assignedToday || []}
            />

            <LeadList
                title="Active Follow-ups"
                leads={data.activeLeads || []}
            />
        </div>
    );

    return (
        <div className="space-y-8 pb-10">
            {/* Header */}
            <div className="flex items-start justify-between">
                <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-400">
                        {dateStr}
                    </p>

                    <h1 className="text-3xl font-black text-gray-900 mt-1">
                        {dayGreeting} 👋
                    </h1>

                    <p className="text-gray-400 font-medium mt-1">
                        [{data.role}] Here's what's on your plate today.
                    </p>
                </div>

                <button
                    onClick={fetchData}
                    aria-label="Refresh dashboard"
                    className="h-10 w-10 rounded-2xl bg-white border border-gray-100 shadow-sm flex items-center justify-center text-gray-400 hover:text-primary transition-colors"
                >
                    <RefreshCw className="h-4 w-4" />
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Main Content Area */}
                <div className="lg:col-span-2 space-y-6">
                    {data.role === 'Admin' &&
                        renderAdminDashboard()}

                    {data.role === 'Lead' &&
                        renderLeadDashboard()}

                    {(
                        data.role === 'Member' ||
                        data.role === 'Sales Person'
                    ) && renderMemberDashboard()}
                </div>

                {/* Notifications Sidebar */}
                <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden flex flex-col h-fit">
                    <div className="px-7 py-5 border-b border-gray-50 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Bell className="h-5 w-5 text-primary" />

                            <h2 className="text-sm font-black text-gray-900">
                                Notifications
                            </h2>
                        </div>

                        <span className="text-xs font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-lg">
                            {(data.notifications || []).filter(
                                (notification) => !notification.read
                            ).length}
                        </span>
                    </div>

                    <div className="px-5 py-3 border-b border-gray-50 flex flex-wrap gap-2">
                        {(
                            [
                                ['all', 'All'],
                                ['lead', 'Leads'],
                                ['meeting', 'Meetings'],
                                ['info', 'System'],
                            ] as const
                        ).map(([value, label]) => (
                            <button
                                key={value}
                                onClick={() => setActiveTab(value)}
                                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                    activeTab === value
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-gray-50 text-gray-500 hover:bg-gray-100'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    <div className="flex-1 overflow-y-auto max-h-[500px]">
                        {visibleNotifs.length === 0 ? (
                            <div className="py-16 flex flex-col items-center gap-3">
                                <Bell className="h-9 w-9 text-gray-200" />

                                <p className="text-sm font-medium text-gray-400 text-center">
                                    {activeTab === 'all'
                                        ? 'All caught up! 🎉'
                                        : 'No notifications in this category'}
                                </p>
                            </div>
                        ) : (
                            <div className="divide-y divide-gray-50">
                                {visibleNotifs.map((notification) => (
                                    <div
                                        key={notification.id}
                                        className="px-6 py-4"
                                    >
                                        <p className="text-sm font-bold text-gray-900">
                                            {notification.title}
                                        </p>

                                        <p className="text-sm font-medium text-gray-600 leading-snug mt-1">
                                            {notification.message}
                                        </p>

                                        <p className="text-xs font-medium text-gray-400 mt-2">
                                            {notification.createdAt
                                                ? new Date(
                                                    notification.createdAt
                                                ).toLocaleString('en-IN')
                                                : notification.time}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

// Helper Components

function StatCard({
    label,
    value,
    icon: Icon,
    color,
    bg,
}: any) {
    return (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex items-center gap-4 hover:shadow-md transition-shadow">
            <div className={`h-11 w-11 rounded-xl ${bg} flex items-center justify-center shrink-0`}>
                <Icon className={`h-5 w-5 ${color}`} />
            </div>

            <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    {label}
                </p>

                <p className="text-2xl font-black text-gray-900">
                    {value ?? 0}
                </p>
            </div>
        </div>
    );
}

function LeadList({
    title,
    leads,
}: {
    title: string;
    leads: any[];
}) {
    return (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-7 py-5 border-b border-gray-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <FolderKanban className="h-5 w-5 text-primary" />

                    <div>
                        <h2 className="text-sm font-black text-gray-900">
                            {title}
                        </h2>

                        <p className="text-xs text-gray-400 font-medium">
                            {leads.length} leads
                        </p>
                    </div>
                </div>
            </div>

            {leads.length === 0 ? (
                <div className="py-12 flex flex-col items-center gap-3">
                    <FolderKanban className="h-10 w-10 text-gray-200" />

                    <p className="text-sm font-medium text-gray-400">
                        No leads found
                    </p>
                </div>
            ) : (
                <div className="divide-y divide-gray-50">
                    {leads.map((lead: any) => {
                        const status =
                            STATUS_CONFIG[lead.status] ||
                            STATUS_CONFIG['New'];

                        return (
                            <div
                                key={lead._id}
                                className="px-7 py-4 flex items-center justify-between hover:bg-gray-50/50 group gap-3"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-black text-xs shrink-0">
                                        {lead.firstName?.[0]}
                                        {lead.lastName?.[0]}
                                    </div>

                                    <div className="min-w-0">
                                        <p className="text-sm font-bold text-gray-900 group-hover:text-primary transition-colors truncate">
                                            {lead.firstName} {lead.lastName}
                                        </p>

                                        <p className="text-xs text-gray-400 font-medium truncate">
                                            {lead.company || lead.email}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                    <span className={`rounded-xl px-3 py-1 text-[10px] font-black uppercase tracking-widest border ${status.bg} ${status.text} ${status.border}`}>
                                        {lead.status}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}