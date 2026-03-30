import React from "react";
import { Helmet } from "react-helmet";
import Layout from "@/components/layout/Layout";
import GmailInbox from "@/components/communications/GmailInbox";
import { Card, CardContent } from "@/components/ui/card";

export default function Communications() {
  return (
    <Layout>
      <Helmet>
        <title>Communications | DOCM</title>
      </Helmet>
      
      <div className="w-full max-w-none space-y-6">
        <h1 className="page-title mb-6">Communications</h1>
        
        <Card className="w-full">
          <CardContent className="p-0">
            <GmailInbox />
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
} 