import { Conversation, Message } from "@/types/communications";

// Mock data for conversations
export const conversations: Conversation[] = [
  {
    id: "1",
    patientName: "Sophie Martin",
    patientAvatar: "https://randomuser.me/api/portraits/women/44.jpg",
    lastMessage: "Bonjour, j'aimerais avoir plus d'informations sur la greffe capillaire",
    time: "10:25",
    unreadCount: 2,
    type: "whatsapp",
    isOnline: true
  },
  {
    id: "2",
    patientName: "Jean Petit",
    patientAvatar: "https://randomuser.me/api/portraits/men/32.jpg",
    lastMessage: "Merci pour les informations sur le traitement PRP",
    time: "Hier",
    unreadCount: 0,
    type: "email",
    subject: "Re: Informations traitement PRP"
  },
  {
    id: "3",
    patientName: "Paul Lefebvre",
    patientAvatar: "https://randomuser.me/api/portraits/men/55.jpg",
    lastMessage: "Est-ce que je dois prendre des médicaments avant la consultation?",
    time: "Hier",
    unreadCount: 1,
    type: "whatsapp",
    isOnline: true
  },
  {
    id: "4",
    patientName: "Marie Leroy",
    patientAvatar: "https://randomuser.me/api/portraits/women/68.jpg",
    lastMessage: "Voici les photos de mon suivi comme demandé",
    time: "23/03",
    unreadCount: 0,
    type: "whatsapp"
  },
  {
    id: "5",
    patientName: "Martin Dupont",
    patientAvatar: "https://randomuser.me/api/portraits/men/41.jpg",
    lastMessage: "J'ai une question concernant mon rendez-vous de suivi",
    time: "22/03",
    unreadCount: 0,
    type: "email",
    subject: "Question RDV suivi"
  },
  {
    id: "6",
    patientName: "Lucie Bernard",
    patientAvatar: "https://randomuser.me/api/portraits/women/33.jpg",
    lastMessage: "Est-ce que les résultats sont normaux ?",
    time: "21/03",
    unreadCount: 0,
    type: "whatsapp"
  },
  {
    id: "7",
    patientName: "François Mercier",
    patientAvatar: "https://randomuser.me/api/portraits/men/76.jpg",
    lastMessage: "J'ai reçu les documents, merci beaucoup",
    time: "20/03",
    unreadCount: 0,
    type: "whatsapp"
  },
  {
    id: "8",
    patientName: "Isabelle Moreau",
    patientAvatar: "https://randomuser.me/api/portraits/women/22.jpg",
    lastMessage: "Résultats de mes analyses sanguines et questions",
    time: "18/03",
    unreadCount: 1,
    type: "email",
    subject: "Résultats analyses sanguines"
  },
  {
    id: "9",
    patientName: "Pierre Lambert",
    patientAvatar: "https://randomuser.me/api/portraits/men/18.jpg",
    lastMessage: "Demande d'attestation médicale pour mon employeur",
    time: "15/03",
    unreadCount: 0,
    type: "email",
    subject: "Attestation médicale urgente"
  },
  {
    id: "10",
    patientName: "Cécile Durand",
    patientAvatar: "https://randomuser.me/api/portraits/women/51.jpg",
    lastMessage: "Confirmation de mon rendez-vous pour demain à 14h30",
    time: "Hier",
    unreadCount: 0,
    type: "email",
    subject: "Confirmation RDV 08/04"
  }
];

// Mock data for messages
export const messages: Message[] = [
  // Conversation WhatsApp avec Sophie Martin
  {
    id: "m1",
    conversationId: "1",
    sender: "patient",
    text: "Bonjour Dr. Durand, j'aimerais avoir plus d'informations sur la greffe capillaire. Quels sont les différents types disponibles?",
    time: "10:05"
  },
  {
    id: "m2",
    conversationId: "1",
    sender: "me",
    text: "Bonjour Sophie, nous proposons principalement deux types de greffes : la méthode FUE (Follicular Unit Extraction) et la méthode FUT (Follicular Unit Transplantation). La méthode FUE est moins invasive et laisse moins de cicatrices.",
    time: "10:10",
    status: "read"
  },
  {
    id: "m3",
    conversationId: "1",
    sender: "patient",
    text: "Je vois, et quelle est la durée de récupération pour chaque méthode ?",
    time: "10:15"
  },
  {
    id: "m4",
    conversationId: "1",
    sender: "me",
    text: "Pour la méthode FUE, vous pouvez généralement reprendre vos activités normales après 3-4 jours. Pour la FUT, il faut compter environ 10-14 jours. Je vous recommande de prendre rendez-vous pour une consultation où nous pourrons évaluer votre cas spécifique.",
    time: "10:20",
    status: "delivered"
  },
  {
    id: "m5",
    conversationId: "1",
    sender: "patient",
    text: "Merci pour ces informations. Est-ce que vous avez des disponibilités la semaine prochaine pour une consultation ?",
    time: "10:25"
  },

  // Email avec Jean Petit
  {
    id: "m6",
    conversationId: "2",
    sender: "patient",
    text: "Bonjour Dr. Durand,\n\nJ'ai vu que votre clinique propose des traitements PRP pour la chute des cheveux. Pourriez-vous m'expliquer en quoi consiste ce traitement, ses avantages et les résultats attendus?\n\nJe souhaite également savoir le nombre de séances habituellement nécessaires et le prix estimé du traitement complet.\n\nMerci d'avance pour ces informations.\n\nCordialement,\nJean Petit",
    time: "Hier, 09:30",
    subject: "Informations traitement PRP",
    isEmail: true
  },
  {
    id: "m7",
    conversationId: "2",
    sender: "me",
    text: "Bonjour Monsieur Petit,\n\nJe vous remercie pour votre intérêt concernant notre traitement PRP (Plasma Riche en Plaquettes).\n\nCe traitement consiste à prélever un échantillon de votre sang, à le centrifuger pour isoler le plasma riche en plaquettes, puis à l'injecter dans votre cuir chevelu. Les facteurs de croissance contenus dans les plaquettes stimulent les follicules pileux, ralentissant la chute et favorisant la repousse.\n\nAvantages principaux :\n- Traitement naturel (utilise vos propres cellules)\n- Peu invasif\n- Peu d'effets secondaires\n- Sessions courtes (30-45 minutes)\n\nNous recommandons généralement 3-4 séances espacées de 4-6 semaines, puis 1-2 séances d'entretien par an. Le prix est de 350€ par séance, soit environ 1200-1400€ pour un traitement complet initial.\n\nN'hésitez pas si vous avez d'autres questions.\n\nCordialement,\nDr. Durand",
    time: "Hier, 10:15",
    status: "read",
    subject: "Re: Informations traitement PRP",
    isEmail: true
  },
  {
    id: "m8",
    conversationId: "2",
    sender: "patient",
    text: "Bonjour Dr. Durand,\n\nMerci beaucoup pour ces informations détaillées sur le traitement PRP. Cela correspond à ce que je recherche.\n\nJe souhaiterais prendre rendez-vous pour une consultation préalable afin d'évaluer si je suis un bon candidat pour ce traitement.\n\nSerait-il possible de vous rencontrer la semaine prochaine?\n\nCordialement,\nJean Petit",
    time: "Hier, 14:45",
    subject: "Re: Informations traitement PRP",
    isEmail: true
  },

  // Email avec Martin Dupont
  {
    id: "m9",
    conversationId: "5",
    sender: "patient",
    text: "Bonjour Docteur,\n\nJ'ai une question concernant mon rendez-vous de suivi prévu le 15 avril à 15h30.\n\nEst-il nécessaire que je vienne à jeun pour les examens que vous avez prescrits? Et dois-je apporter autre chose que ma carte vitale et les résultats de mes précédentes analyses?\n\nMerci d'avance pour votre réponse.\n\nCordialement,\nMartin Dupont",
    time: "22/03, 11:20",
    subject: "Question RDV suivi",
    isEmail: true
  },
  {
    id: "m10",
    conversationId: "5",
    sender: "me",
    text: "Bonjour Monsieur Dupont,\n\nPour votre rendez-vous du 15 avril, il n'est pas nécessaire de venir à jeun, les examens prévus ne le requièrent pas.\n\nVeuillez apporter :\n- Votre carte vitale et votre carte de mutuelle\n- Les résultats de vos analyses antérieures\n- La liste de vos médicaments actuels\n- Tout nouveau symptôme que vous auriez remarqué depuis notre dernière consultation\n\nAu plaisir de vous revoir prochainement.\n\nCordialement,\nDr. Durand",
    time: "22/03, 14:45",
    status: "read",
    subject: "Re: Question RDV suivi",
    isEmail: true
  },

  // Email avec Isabelle Moreau
  {
    id: "m11",
    conversationId: "8",
    sender: "patient",
    text: "Bonjour Dr. Durand,\n\nJe vous transmets en pièce jointe les résultats de mes analyses sanguines effectuées hier comme vous me l'aviez demandé.\n\nJ'ai remarqué que mon taux de ferritine est à 15 ng/mL. Est-ce que cela explique ma fatigue persistante?\n\nJ'ai également une question concernant le taux de cholestérol qui semble légèrement élevé (2,35 g/L). Faut-il que je modifie mon alimentation?\n\nMerci d'avance pour vos conseils.\n\nBien cordialement,\nIsabelle Moreau",
    time: "18/03, 09:15",
    subject: "Résultats analyses sanguines",
    isEmail: true,
    attachments: [
      { name: "resultats_analyses_moreau.pdf", type: "application/pdf", size: "1.2 MB" }
    ]
  },

  // Email avec Pierre Lambert
  {
    id: "m12",
    conversationId: "9",
    sender: "patient",
    text: "Bonjour Docteur,\n\nSuite à notre consultation de la semaine dernière concernant mon mal de dos, mon employeur me demande une attestation médicale justifiant l'aménagement de mon poste de travail.\n\nPourriez-vous me faire parvenir ce document par email ou dois-je venir le chercher à votre cabinet?\n\nC'est assez urgent car mon responsable en a besoin pour la fin de semaine.\n\nAvec mes remerciements,\nPierre Lambert",
    time: "15/03, 16:40",
    subject: "Attestation médicale urgente",
    isEmail: true
  },
  {
    id: "m13",
    conversationId: "9",
    sender: "me",
    text: "Cher Monsieur Lambert,\n\nJ'ai bien pris note de votre demande d'attestation médicale.\n\nJ'ai préparé le document nécessaire que vous trouverez en pièce jointe à cet email. Ce document précise les aménagements recommandés pour votre poste de travail en raison de vos problèmes de dos.\n\nSi votre employeur nécessite des précisions supplémentaires, n'hésitez pas à me le faire savoir.\n\nJe vous souhaite un prompt rétablissement.\n\nCordialement,\nDr. Durand",
    time: "15/03, 17:30",
    status: "read",
    subject: "Re: Attestation médicale urgente",
    isEmail: true,
    attachments: [
      { name: "attestation_medicale_lambert.pdf", type: "application/pdf", size: "520 KB" }
    ]
  },

  // Email avec Cécile Durand
  {
    id: "m14",
    conversationId: "10",
    sender: "patient",
    text: "Bonjour,\n\nJe vous contacte pour confirmer mon rendez-vous prévu demain (8 avril) à 14h30 pour ma consultation annuelle.\n\nPourriez-vous également me préciser si les résultats de mes dernières analyses seront disponibles lors de cette consultation?\n\nMerci d'avance,\nCécile Durand",
    time: "Hier, 10:05",
    subject: "Confirmation RDV 08/04",
    isEmail: true
  },
  {
    id: "m15",
    conversationId: "10",
    sender: "me",
    text: "Bonjour Madame Durand,\n\nJe vous confirme votre rendez-vous pour demain, le 8 avril à 14h30.\n\nConcernant vos analyses, j'ai bien reçu les résultats et nous pourrons les discuter lors de votre consultation. Tout semble dans les normes à première vue.\n\nÀ demain donc.\n\nCordialement,\nDr. Durand",
    time: "Hier, 11:30",
    status: "delivered",
    subject: "Re: Confirmation RDV 08/04",
    isEmail: true
  }
];

// Function to get messages for a specific conversation
export const getConversationMessages = (conversationId: string): Message[] => {
  return messages.filter(message => message.conversationId === conversationId);
};
