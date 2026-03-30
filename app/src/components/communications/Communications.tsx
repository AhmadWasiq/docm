import React from 'react';
import GmailInbox from './GmailInbox';

export default function Communications() {
  return (
    <div className="flex flex-col h-[calc(100vh-3rem)] w-full max-w-full">
      <div className="bg-background border-b p-4">
        <h1 className="text-2xl font-bold">Communications</h1>
        <p className="text-muted-foreground text-sm mt-1">Gérez vos emails et communications avec les patients</p>
      </div>
      
      <div className="flex-1 overflow-hidden w-full">
        <GmailInbox />
      </div>
    </div>
  );
} 