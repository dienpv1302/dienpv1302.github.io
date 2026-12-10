// Sinh tự động từ tools/src/expanding/t01.json bởi tools/build_unit.py — sửa file nguồn rồi build lại.
TFL.register({
 "book": "expanding",
 "test": 1,
 "units": [
  1,
  4
 ],
 "pages": [
  98,
  99
 ],
 "focus": "Picture-based questions",
 "tip": "PREDICT: Some tests (like the TOEIC® test) have picture-based questions. Scan the photos quickly at the beginning of the test and try to use them to predict what you will hear.",
 "sections": [
  {
   "id": "p1",
   "kind": "test",
   "title": "Part 1",
   "track": "expanding-4-2",
   "page": 98,
   "intro": "Look at the pictures. For each picture you will hear four statements. Choose the statement that matches the picture.",
   "script": [
    {
     "item": 1,
     "lines": [
      {
       "id": "p1-1",
       "sp": "A",
       "text": "The speaker is broken.",
       "start": 22.47,
       "end": 24.15
      },
      {
       "id": "p1-2",
       "sp": "B",
       "text": "They're setting up the chairs.",
       "start": 27.67,
       "end": 29.47
      },
      {
       "id": "p1-3",
       "sp": "C",
       "text": "They're attending a presentation.",
       "start": 32.33,
       "end": 34.75
      },
      {
       "id": "p1-4",
       "sp": "D",
       "text": "They're standing in the hall.",
       "start": 37.91,
       "end": 40.05
      }
     ],
     "start": 20.47,
     "end": 45.57
    },
    {
     "item": 2,
     "lines": [
      {
       "id": "p1-5",
       "sp": "A",
       "text": "He's concentrating on what he's doing.",
       "start": 47.87,
       "end": 50.47
      },
      {
       "id": "p1-6",
       "sp": "B",
       "text": "He's returning the book to the library.",
       "start": 53.83,
       "end": 56.33
      },
      {
       "id": "p1-7",
       "sp": "C",
       "text": "He's opening his notebook.",
       "start": 59.49,
       "end": 61.69
      },
      {
       "id": "p1-8",
       "sp": "D",
       "text": "He's putting the books on the table.",
       "start": 64.87,
       "end": 67.43
      }
     ],
     "start": 45.87,
     "end": 69.39
    },
    {
     "item": 3,
     "lines": [
      {
       "id": "p1-9",
       "sp": "A",
       "text": "Three women are playing guitars.",
       "start": 71.69,
       "end": 77.91
      },
      {
       "id": "p1-10",
       "sp": "B",
       "text": "The stage is in a big hall.",
       "start": 81.49,
       "end": 83.77
      },
      {
       "id": "p1-11",
       "sp": "C",
       "text": "They are playing a rock concert.",
       "start": 86.79,
       "end": 89.15
      },
      {
       "id": "p1-12",
       "sp": "D",
       "text": "The audience is close to the stage.",
       "start": 92.35,
       "end": 95.17
      }
     ],
     "start": 69.69,
     "end": 100.75
    },
    {
     "item": 4,
     "lines": [
      {
       "id": "p1-13",
       "sp": "A",
       "text": "The area is not too crowded.",
       "start": 103.05,
       "end": 105.61
      },
      {
       "id": "p1-14",
       "sp": "B",
       "text": "The meeting is well attended.",
       "start": 109.11,
       "end": 111.09
      },
      {
       "id": "p1-15",
       "sp": "C",
       "text": "The market is under the trees.",
       "start": 114.33,
       "end": 116.67
      },
      {
       "id": "p1-16",
       "sp": "D",
       "text": "There're a lot of people at the mall.",
       "start": 120.08,
       "end": 122.47
      }
     ],
     "start": 101.05,
     "end": 128.37
    },
    {
     "item": 5,
     "lines": [
      {
       "id": "p1-17",
       "sp": "A",
       "text": "The students are relaxing.",
       "start": 130.67,
       "end": 132.85
      },
      {
       "id": "p1-18",
       "sp": "B",
       "text": "They are walking up the steps.",
       "start": 136.09,
       "end": 138.33
      },
      {
       "id": "p1-19",
       "sp": "C",
       "text": "The campers are enjoying themselves.",
       "start": 141.67,
       "end": 144.53
      },
      {
       "id": "p1-20",
       "sp": "D",
       "text": "They are attending a lecture.",
       "start": 147.65,
       "end": 150.15
      }
     ],
     "start": 128.67,
     "end": 156.15
    },
    {
     "item": 6,
     "lines": [
      {
       "id": "p1-21",
       "sp": "A",
       "text": "He's wearing glasses.",
       "start": 158.45,
       "end": 160.43
      },
      {
       "id": "p1-22",
       "sp": "B",
       "text": "He's staring at the monitor.",
       "start": 164.17,
       "end": 166.27
      },
      {
       "id": "p1-23",
       "sp": "C",
       "text": "He's opening the screen.",
       "start": 169.59,
       "end": 171.63
      },
      {
       "id": "p1-24",
       "sp": "D",
       "text": "He's loosening his tie.",
       "start": 174.75,
       "end": 176.91
      }
     ],
     "start": 156.45,
     "end": 176.91
    }
   ],
   "tasks": [
    {
     "id": "q",
     "title": "Questions 1–6",
     "prompt": "Choose the statement that matches the picture.",
     "q": [
      {
       "item": 1,
       "label": "1.",
       "type": "choice",
       "opts": [
        "A",
        "B",
        "C",
        "D"
       ],
       "ans": 2,
       "img": "app/img/expanding/t01-q1.jpg",
       "id": "p1.q.1"
      },
      {
       "item": 2,
       "label": "2.",
       "type": "choice",
       "opts": [
        "A",
        "B",
        "C",
        "D"
       ],
       "ans": 0,
       "img": "app/img/expanding/t01-q2.jpg",
       "id": "p1.q.2"
      },
      {
       "item": 3,
       "label": "3.",
       "type": "choice",
       "opts": [
        "A",
        "B",
        "C",
        "D"
       ],
       "ans": 2,
       "img": "app/img/expanding/t01-q3.jpg",
       "id": "p1.q.3"
      },
      {
       "item": 4,
       "label": "4.",
       "type": "choice",
       "opts": [
        "A",
        "B",
        "C",
        "D"
       ],
       "ans": 3,
       "img": "app/img/expanding/t01-q4.jpg",
       "id": "p1.q.4"
      },
      {
       "item": 5,
       "label": "5.",
       "type": "choice",
       "opts": [
        "A",
        "B",
        "C",
        "D"
       ],
       "ans": 0,
       "img": "app/img/expanding/t01-q5.jpg",
       "id": "p1.q.5"
      },
      {
       "item": 6,
       "label": "6.",
       "type": "choice",
       "opts": [
        "A",
        "B",
        "C",
        "D"
       ],
       "ans": 1,
       "img": "app/img/expanding/t01-q6.jpg",
       "id": "p1.q.6"
      }
     ]
    }
   ],
   "_match": 0.992
  },
  {
   "id": "p2",
   "kind": "test",
   "title": "Part 2",
   "track": "expanding-4-3",
   "page": 99,
   "intro": "Listen to each question. Choose the correct response.",
   "script": [
    {
     "item": 7,
     "lines": [
      {
       "id": "p2-1",
       "sp": "Q",
       "text": "Haven't we met somewhere before?",
       "start": 14.57,
       "end": 16.69
      },
      {
       "id": "p2-2",
       "sp": "A",
       "text": "You're right, we haven't met.",
       "start": 20.03,
       "end": 22.25
      },
      {
       "id": "p2-3",
       "sp": "B",
       "text": "I'm afraid I don't recall.",
       "start": 25.11,
       "end": 27.43
      },
      {
       "id": "p2-4",
       "sp": "C",
       "text": "I met someone at the party.",
       "start": 31.01,
       "end": 33.03
      }
     ],
     "start": 12.57,
     "end": 37.05
    },
    {
     "item": 8,
     "lines": [
      {
       "id": "p2-5",
       "sp": "Q",
       "text": "Do you remember me from school?",
       "start": 39.35,
       "end": 41.61
      },
      {
       "id": "p2-6",
       "sp": "A",
       "text": "I graduated three years ago.",
       "start": 44.79,
       "end": 47.35
      },
      {
       "id": "p2-7",
       "sp": "B",
       "text": "Yes, I remember that student.",
       "start": 50.37,
       "end": 52.69
      },
      {
       "id": "p2-8",
       "sp": "C",
       "text": "Sorry, were you in my math class?",
       "start": 56.11,
       "end": 59.05
      }
     ],
     "start": 37.35,
     "end": 63.19
    },
    {
     "item": 9,
     "lines": [
      {
       "id": "p2-9",
       "sp": "Q",
       "text": "What are you doing this weekend?",
       "start": 65.49,
       "end": 67.39
      },
      {
       "id": "p2-10",
       "sp": "A",
       "text": "I'm going there with my friends.",
       "start": 70.73,
       "end": 73.09
      },
      {
       "id": "p2-11",
       "sp": "B",
       "text": "I have to work on Monday.",
       "start": 76.27,
       "end": 78.59
      },
      {
       "id": "p2-12",
       "sp": "C",
       "text": "Nothing special, really.",
       "start": 81.99,
       "end": 83.99
      }
     ],
     "start": 63.49,
     "end": 88.27
    },
    {
     "item": 10,
     "lines": [
      {
       "id": "p2-13",
       "sp": "Q",
       "text": "How did you make a success of your business?",
       "start": 90.57,
       "end": 93.55
      },
      {
       "id": "p2-14",
       "sp": "A",
       "text": "Yes, I made quite a big profit last year.",
       "start": 97.15,
       "end": 101.09
      },
      {
       "id": "p2-15",
       "sp": "B",
       "text": "The key thing is customer service.",
       "start": 103.77,
       "end": 106.99
      },
      {
       "id": "p2-16",
       "sp": "C",
       "text": "I paid the excess and fixed the damage.",
       "start": 110.37,
       "end": 113.35
      }
     ],
     "start": 88.57,
     "end": 117.43
    },
    {
     "item": 11,
     "lines": [
      {
       "id": "p2-17",
       "sp": "Q",
       "text": "Why were you late for the meeting this morning?",
       "start": 119.73,
       "end": 122.15
      },
      {
       "id": "p2-18",
       "sp": "A",
       "text": "I had to take my son to the doctor.",
       "start": 125.27,
       "end": 128.31
      },
      {
       "id": "p2-19",
       "sp": "B",
       "text": "The meeting finished at 9 PM last night.",
       "start": 131.47,
       "end": 134.65
      },
      {
       "id": "p2-20",
       "sp": "C",
       "text": "It was my first time meeting him.",
       "start": 138.11,
       "end": 140.65
      }
     ],
     "start": 117.73,
     "end": 144.59
    },
    {
     "item": 12,
     "lines": [
      {
       "id": "p2-21",
       "sp": "Q",
       "text": "Excuse me. Don't I know you?",
       "start": 146.89,
       "end": 149.49
      },
      {
       "id": "p2-22",
       "sp": "A",
       "text": "I'm from Los Angeles.",
       "start": 152.85,
       "end": 154.47
      },
      {
       "id": "p2-23",
       "sp": "B",
       "text": "Oh, that's no problem.",
       "start": 157.81,
       "end": 159.79
      },
      {
       "id": "p2-24",
       "sp": "C",
       "text": "Yes. We met last year.",
       "start": 163.17,
       "end": 165.43
      }
     ],
     "start": 144.89,
     "end": 165.43
    }
   ],
   "tasks": [
    {
     "id": "q",
     "title": "Questions 7–12",
     "prompt": "Choose the correct response.",
     "q": [
      {
       "item": 7,
       "label": "7.",
       "type": "choice",
       "opts": [
        "You're right, we haven't met.",
        "I'm afraid I don't recall.",
        "I met someone at the party."
       ],
       "ans": 1,
       "id": "p2.q.1"
      },
      {
       "item": 8,
       "label": "8.",
       "type": "choice",
       "opts": [
        "I graduated three years ago.",
        "Yes, I remember that student.",
        "Sorry, were you in my math class?"
       ],
       "ans": 2,
       "id": "p2.q.2"
      },
      {
       "item": 9,
       "label": "9.",
       "type": "choice",
       "opts": [
        "I'm going there with my friends.",
        "I have to work on Monday.",
        "Nothing special, really."
       ],
       "ans": 2,
       "id": "p2.q.3"
      },
      {
       "item": 10,
       "label": "10.",
       "type": "choice",
       "opts": [
        "Yes, I made quite a big profit last year.",
        "The key thing is customer service.",
        "I paid the excess and fixed the damage."
       ],
       "ans": 1,
       "id": "p2.q.4"
      },
      {
       "item": 11,
       "label": "11.",
       "type": "choice",
       "opts": [
        "I had to take my son to the doctor.",
        "The meeting finished at 9 PM last night.",
        "It was my first time meeting him."
       ],
       "ans": 0,
       "id": "p2.q.5"
      },
      {
       "item": 12,
       "label": "12.",
       "type": "choice",
       "opts": [
        "I'm from Los Angeles.",
        "Oh, that's no problem.",
        "Yes. We met last year."
       ],
       "ans": 2,
       "id": "p2.q.6"
      }
     ]
    }
   ],
   "_match": 0.993
  },
  {
   "id": "p3",
   "kind": "test",
   "title": "Part 3",
   "track": "expanding-4-4",
   "page": 99,
   "intro": "Listen to the following conversation. Choose the correct answer for each question.",
   "script": [
    {
     "item": 13,
     "lines": [
      {
       "id": "p3-1",
       "sp": "W",
       "text": "So, I hear you're working at Lorenzo's. What's it like to work with him? I heard he's a real tough boss to work for.",
       "start": 13.73,
       "end": 21.81
      },
      {
       "id": "p3-2",
       "sp": "M",
       "text": "Mm… it isn't easy working for such a perfectionist, but he is so creative, especially with his desserts. I feel like I'm learning a lot just by watching him. How about you? Are you still at the \"Magic Pan\"?",
       "start": 22.27,
       "end": 37.15
      },
      {
       "id": "p3-3",
       "sp": "W",
       "text": "Yeah, been there three years now. I like the atmosphere in the kitchen there, although the food they serve isn't really the kind I want to be making, and I'm definitely not learning much. The money could be better too.",
       "start": 37.35,
       "end": 51.43
      },
      {
       "id": "p3-4",
       "sp": "M",
       "text": "Well, there may be a vacancy coming up at Lorenzo's – I can put in a good word for you if you like.",
       "start": 51.51,
       "end": 57.85
      }
     ],
     "start": 11.73,
     "end": 89.54
    }
   ],
   "tasks": [
    {
     "id": "q",
     "title": "Questions 13–15",
     "prompt": "Choose the correct answer for each question.",
     "q": [
      {
       "item": 13,
       "label": "13. What do the speakers do for a living?",
       "type": "choice",
       "opts": [
        "They are chefs.",
        "They are students.",
        "They are office workers.",
        "They are artists."
       ],
       "ans": 0,
       "id": "p3.q.1"
      },
      {
       "item": 13,
       "label": "14. How does the man feel about his boss?",
       "type": "choice",
       "opts": [
        "He is strict but inspiring.",
        "He doesn't take care in his work.",
        "He doesn't have a good word to say about him.",
        "He is not very good at his job."
       ],
       "ans": 0,
       "id": "p3.q.2"
      },
      {
       "item": 13,
       "label": "15. What does the woman say about her job?",
       "type": "choice",
       "opts": [
        "She has worked there for three months.",
        "She is not completely happy with it.",
        "She is looking for a new job.",
        "She doesn't like the people she works with."
       ],
       "ans": 1,
       "id": "p3.q.3"
      }
     ]
    }
   ],
   "_match": 1.0
  }
 ]
});
