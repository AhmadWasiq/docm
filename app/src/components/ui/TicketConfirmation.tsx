export default function TicketConfirmation() {
  return (
    <div className="max-w-sm mx-auto bg-white rounded-3xl shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-6 pb-4">
        <button className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 transition-colors">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="text-lg font-bold tracking-wide">TICKET PURCHASE CONFIRMATION</h1>
        <div className="w-8"></div>
      </div>

      {/* Airplane Image Placeholder */}
      <div className="mx-6 mb-6 h-32 bg-gradient-to-r from-blue-400 via-blue-500 to-blue-600 rounded-2xl relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-blue-400/20 to-transparent"></div>
        <div className="absolute bottom-4 right-4 text-white/80">
          <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
            <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>
          </svg>
        </div>
        {/* Cloud-like shapes for visual effect */}
        <div className="absolute top-2 left-4 w-12 h-6 bg-white/20 rounded-full"></div>
        <div className="absolute top-6 left-8 w-8 h-4 bg-white/15 rounded-full"></div>
        <div className="absolute top-4 right-12 w-10 h-5 bg-white/25 rounded-full"></div>
      </div>

      {/* Route Section */}
      <div className="px-6 mb-8">
        <div className="flex items-center justify-between mb-4">
          <div className="text-center">
            <div className="text-4xl font-bold mb-1">NYC</div>
            <div className="text-gray-500 text-sm font-medium tracking-wide">NEW YORK</div>
          </div>
          
          <div className="flex flex-col items-center mx-4">
            <div className="text-lg font-semibold mb-1">04:25</div>
            <div className="flex items-center">
              <div className="w-12 h-px bg-gray-300"></div>
              <div className="mx-2 text-blue-500">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>
                </svg>
              </div>
              <div className="w-12 h-px bg-gray-300"></div>
            </div>
          </div>
          
          <div className="text-center">
            <div className="text-4xl font-bold mb-1">YYZ</div>
            <div className="text-gray-500 text-sm font-medium tracking-wide">TORONTO</div>
          </div>
        </div>
      </div>

      {/* Flight Details */}
      <div className="px-6 mb-8">
        <div className="grid grid-cols-2 gap-6 mb-6">
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">FLIGHT NO</div>
            <div className="font-bold text-lg">I-0274</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">FULL NAME</div>
            <div className="font-bold text-lg">Olena Kmetiuk</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">DATE</div>
            <div className="font-bold">31/01/2022</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">DEPARTURE</div>
            <div className="font-bold">04:12 pm</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">ARRIVAL</div>
            <div className="font-bold">08:37 pm</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-8">
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">CLASS</div>
            <div className="font-bold">Business</div>
          </div>
          <div>
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">PASSPORT</div>
            <div className="font-bold">P12345678</div>
          </div>
          <div />
        </div>

        {/* Price Section */}
        <div className="text-center mb-8">
          <div className="text-xs text-gray-500 uppercase tracking-wide mb-1">PRICE</div>
          <div className="text-3xl font-bold text-green-600">$1,250</div>
        </div>
      </div>


      {/* Action Button */}
      <div className="px-6 pb-6">
        <button className="w-full bg-blue-600 text-white font-semibold py-4 rounded-2xl text-lg tracking-wide shadow-md hover:bg-blue-700 transition-colors">
          Confirm Purchase
        </button>
      </div>
    </div>
  );
}
