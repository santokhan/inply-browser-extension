import { useState } from "react";
import { useGroups } from "../../../hooks/useGroups";
import { normalizeTenderId } from "../../../utils/tenderBasket.js";
import { toast } from "react-toastify";

export default function RuleGroupForm({ onClose = () => { }}) {
    const [name, setName] = useState("");
    const [tenderId, setTenderId] = useState("");
    const { addGroup } = useGroups();

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!name.trim()) return;

        let normalizedTenderId = "";
        try {
            if (tenderId.trim()) normalizedTenderId = normalizeTenderId(tenderId);
        } catch (error) {
            toast.info(error.message);
            return;
        }

        await addGroup(name.trim(), normalizedTenderId);
        setName("");
        setTenderId("");
        onClose();
    };

    return (
        <form
            onSubmit={handleSubmit}
            className="bg-white p-3 rounded-xl shadow-sm space-y-2 border border-gray-100 mx-3 my-2"
        >
            <input
                name="group"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="New Group Name (Ex: EGP Tenderer Info)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200"
                autoFocus
                required
            />

            <label className="block space-y-1">
                <span className="text-xs text-gray-600">Tender ID for Auto Fill (optional)</span>
                <input
                    name="tenderId"
                    value={tenderId}
                    onChange={(e) => setTenderId(e.target.value)}
                    placeholder="Enter the tender ID"
                    inputMode="numeric"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200"
                />
            </label>

            <div className="flex items-center gap-2 mt-1">
                <button className="w-full default">
                    Add Group
                </button>
            </div>
        </form>
    );
}