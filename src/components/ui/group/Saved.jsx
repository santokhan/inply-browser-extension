import { useState, useEffect } from "react";
import { useRules } from "../../../hooks/useRules";
import { useGroups } from "../../../hooks/useGroups";
import { ArrowDown, ArrowUp } from "lucide-react";
import { toast } from "react-toastify";
import { normalizeTenderId } from "../../../utils/tenderBasket.js";

function EditGroupForm({ initialValue, initialTenderId, onCancel, onSave }) {
    const [name, setName] = useState(initialValue);
    const [tenderId, setTenderId] = useState(initialTenderId || "");

    return (
        <form
            className="w-full flex items-center gap-2"
            onSubmit={(e) => {
                e.preventDefault();
                let normalizedTenderId = "";
                try {
                    if (tenderId.trim()) normalizedTenderId = normalizeTenderId(tenderId);
                } catch (error) {
                    toast.info(error.message);
                    return;
                }
                onSave({ name: name.trim(), tenderId: normalizedTenderId });
            }}
        >
            <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
                className="sm min-w-0 flex-1"
            />
            <input
                value={tenderId}
                onChange={(e) => setTenderId(e.target.value)}
                placeholder="Tender ID"
                aria-label="Tender ID for Auto Fill"
                inputMode="numeric"
                className="sm w-28"
            />

            <button className="sm">Save</button>

            <button
                type="button"
                onClick={onCancel}
                className="text-xs px-2 py-1 secondary-gradient bg-neutral-900 text-white rounded"
            >Cancel</button>
        </form>
    );
}

export default function SavedGroups() {
    const { groups, editGroup, deleteGroup, moveGroup } = useGroups();
    const { rules } = useRules();

    const [editingId, setEditingId] = useState(null);

    return (
        <div className="p-3 space-y-2">
            {groups.length === 0 && (
                <div className="text-xs text-gray-400 text-center py-4">
                    No groups yet
                </div>
            )}

            {groups.map((group, index) => (
                <div
                    key={group.id}
                    className="flex items-center gap-2 bg-white p-3 rounded-md shadow-sm"
                >
                    <div className="flex flex-col">
                        <button type="button" onClick={() => moveGroup(group.id, "up")} disabled={index === 0} aria-label={`Move ${group.name} up`} className="text-gray-400 hover:text-gray-700 disabled:opacity-30 disabled:cursor-not-allowed">
                            <ArrowUp size={14} />
                        </button>
                        <button type="button" onClick={() => moveGroup(group.id, "down")} disabled={index === groups.length - 1} aria-label={`Move ${group.name} down`} className="text-gray-400 hover:text-gray-700 disabled:opacity-30 disabled:cursor-not-allowed">
                            <ArrowDown size={14} />
                        </button>
                    </div>
                    {editingId === group.id ? (
                        <EditGroupForm
                            initialValue={group.name}
                            initialTenderId={group.tenderId}
                            onCancel={() => setEditingId(null)}
                            onSave={async (value) => {
                                await editGroup(group.id, value.name, value.tenderId);
                                setEditingId(null);
                            }}
                        />
                    ) : (
                        <>
                            <span className="flex-1 text-sm font-medium px-1 truncate">
                                {group.name}
                            </span>
                            {group.tenderId && (
                                <span className="text-xs text-gray-500 whitespace-nowrap">
                                    Tender {group.tenderId}
                                </span>
                            )}

                            <button
                                onClick={() => setEditingId(group.id)}
                                className="text-xs px-2 py-1 secondary-gradient bg-neutral-900 text-white rounded hover:bg-gray-200"
                            >Edit</button>
                        </>
                    )}

                    <button
                        onClick={() => {
                            if (rules?.some((rule) => String(rule.groupId ?? rule.group?.id) === String(group.id))) {
                                toast.info("Rules exist in this group.");
                                return;
                            }
                            deleteGroup(group.id);
                        }}
                        className="text-xs px-2 py-1 danger-gradient bg-red-600 text-white rounded hover:bg-red-700"
                    >Delete</button>
                </div>
            ))}
        </div>
    );
}
