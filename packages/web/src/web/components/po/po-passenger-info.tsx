import { Plus, Trash2, ShieldCheck, BookUser } from "lucide-react";
import { Field, TextInput, SelectInput, DateInput, Section, CheckPill, GhostButton } from "./po-fields";
import {
  GENDERS,
  IDENTITY_DOC_TYPES,
  PASSPORT_TYPES,
  emptyPassenger,
  type PoPassenger,
  type PoTicketItem,
} from "../../types/po";

export function PassengerInfoSection({
  passengers,
  setPassengers,
  tickets,
  showPassport,
  setShowPassport,
  showIdentity,
  setShowIdentity,
}: {
  passengers: PoPassenger[];
  setPassengers: (v: PoPassenger[]) => void;
  tickets: PoTicketItem[];
  showPassport: boolean;
  setShowPassport: (v: boolean) => void;
  showIdentity: boolean;
  setShowIdentity: (v: boolean) => void;
}) {
  const upd = (i: number, patch: Partial<PoPassenger>) =>
    setPassengers(passengers.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const add = () => setPassengers([...passengers, emptyPassenger()]);
  const remove = (i: number) => setPassengers(passengers.filter((_, idx) => idx !== i));

  const ticketNames = tickets.map((t, i) => t.passengerName || `Ticket #${i + 1}`);

  return (
    <Section
      index="7"
      title="ADVANCED PASSENGER INFORMATION"
      subtitle="Immigration compliance, passport validation, and identity document record logs"
      icon={<BookUser size={16} />}
      actions={
        <>
          <CheckPill checked={showPassport} onChange={setShowPassport} label="Passport Information" />
          <CheckPill checked={showIdentity} onChange={setShowIdentity} label="Identity Information" />
          <GhostButton onClick={add} className="border-blue-200 text-blue-700">
            <Plus size={13} /> Add Passenger APIS Records
          </GhostButton>
        </>
      }
    >
      {passengers.length === 0 ? (
        <div className="text-center text-sm text-gray-400 py-10 border border-dashed border-gray-200 rounded-xl">
          No APIS records captured — add a passenger record to log passport and identity details.
        </div>
      ) : (
        <div className="space-y-5">
          {passengers.map((p, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-5 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="grid grid-cols-2 gap-4 flex-1">
                  <Field label="Select Passenger From Tickets *">
                    <SelectInput
                      value={p.travellerName}
                      onChange={(v) => upd(i, { travellerName: v })}
                      options={ticketNames}
                      placeholder="-- Choose Traveller --"
                    />
                  </Field>
                  <Field label="Manual Traveller Name Override">
                    <TextInput
                      value={p.travellerName}
                      onChange={(v) => upd(i, { travellerName: v })}
                      placeholder="Jonathan Miller"
                    />
                  </Field>
                </div>
                <button
                  onClick={() => remove(i)}
                  className="text-gray-300 hover:text-red-600 mt-5"
                  title="Remove record"
                >
                  <Trash2 size={15} />
                </button>
              </div>

              {showPassport && (
                <div className="border border-gray-200 rounded-lg p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-500 mb-4 flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-blue-600" /> Passport Information
                  </p>
                  <div className="grid grid-cols-3 gap-4">
                    <Field label="Nationality *">
                      <TextInput value={p.nationality} onChange={(v) => upd(i, { nationality: v })} placeholder="Sri Lankan" />
                    </Field>
                    <Field label="Surname *">
                      <TextInput value={p.surname} onChange={(v) => upd(i, { surname: v })} upper placeholder="MILLER" />
                    </Field>
                    <Field label="Given Name(s) *">
                      <TextInput value={p.givenName} onChange={(v) => upd(i, { givenName: v })} upper placeholder="JONATHAN" />
                    </Field>
                    <Field label="Passport Number *">
                      <TextInput value={p.passportNumber} onChange={(v) => upd(i, { passportNumber: v })} upper mono placeholder="N1234567" />
                    </Field>
                    <Field label="Issuing Country">
                      <TextInput value={p.issuingCountry} onChange={(v) => upd(i, { issuingCountry: v })} placeholder="Sri Lanka" />
                    </Field>
                    <Field label="Date Of Birth">
                      <DateInput value={p.dateOfBirth} onChange={(v) => upd(i, { dateOfBirth: v })} />
                    </Field>
                    <Field label="Gender">
                      <SelectInput value={p.gender} onChange={(v) => upd(i, { gender: v })} options={GENDERS} placeholder="Select" />
                    </Field>
                    <Field label="Passport Expiry Date">
                      <DateInput value={p.passportExpiry} onChange={(v) => upd(i, { passportExpiry: v })} />
                    </Field>
                    <Field label="Passport Type">
                      <SelectInput value={p.passportType} onChange={(v) => upd(i, { passportType: v })} options={PASSPORT_TYPES} />
                    </Field>
                    <Field label="Place Of Issue">
                      <TextInput value={p.placeOfIssue} onChange={(v) => upd(i, { placeOfIssue: v })} placeholder="Colombo" />
                    </Field>
                    <Field label="Passport Issue Date">
                      <DateInput value={p.passportIssueDate} onChange={(v) => upd(i, { passportIssueDate: v })} />
                    </Field>
                    <Field label="Passport Remarks">
                      <TextInput value={p.passportRemarks} onChange={(v) => upd(i, { passportRemarks: v })} placeholder="Notes..." />
                    </Field>
                  </div>
                </div>
              )}

              {showIdentity && (
                <div className="border border-gray-200 rounded-lg p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-gray-500 mb-4 flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-violet-600" /> Identity Information
                  </p>
                  <div className="grid grid-cols-3 gap-4">
                    <Field label="Identity Type *">
                      <SelectInput value={p.identityDocType} onChange={(v) => upd(i, { identityDocType: v })} options={IDENTITY_DOC_TYPES} />
                    </Field>
                    <Field label="National ID / NIC">
                      <TextInput value={p.nationalId} onChange={(v) => upd(i, { nationalId: v })} upper mono placeholder="199012345678" />
                    </Field>
                    <Field label="Visa Number">
                      <TextInput value={p.visaNumber} onChange={(v) => upd(i, { visaNumber: v })} upper mono placeholder="VFS-992191" />
                    </Field>
                    <Field label="Secondary Document Type">
                      <TextInput value={p.secondaryDocType} onChange={(v) => upd(i, { secondaryDocType: v })} placeholder="Residence Permit" />
                    </Field>
                    <Field label="Secondary Document Number">
                      <TextInput value={p.secondaryDocNumber} onChange={(v) => upd(i, { secondaryDocNumber: v })} mono placeholder="RP-88213" />
                    </Field>
                    <Field label="Frequent Flyer Airline">
                      <TextInput value={p.frequentFlyerAirline} onChange={(v) => upd(i, { frequentFlyerAirline: v })} placeholder="Sri Lankan (UL)" />
                    </Field>
                    <Field label="Frequent Flyer Number">
                      <TextInput value={p.frequentFlyerNumber} onChange={(v) => upd(i, { frequentFlyerNumber: v })} mono upper placeholder="UL7788123" />
                    </Field>
                    <Field label="Identity Remarks" className="col-span-2">
                      <TextInput value={p.identityRemarks} onChange={(v) => upd(i, { identityRemarks: v })} placeholder="Identity notes..." />
                    </Field>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
