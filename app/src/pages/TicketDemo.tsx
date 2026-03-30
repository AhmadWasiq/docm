import TicketConfirmation from "@/components/ui/TicketConfirmation";

export default function TicketDemo() {
  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <div className="space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Boarding Pass UI Demo</h1>
          <p className="text-gray-600">A high-quality mobile boarding pass component</p>
        </div>
        
        <TicketConfirmation />
        
        <div className="text-center">
          <button
            onClick={() => window.history.back()}
            className="px-4 py-2 text-blue-600 hover:text-blue-800 underline"
          >
            ← Go Back
          </button>
        </div>
      </div>
    </div>
  );
}
