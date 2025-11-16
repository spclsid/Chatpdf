"use client";
import React, { useState, useEffect, useRef } from "react";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { SendIcon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Message } from "ai";

type Props = { chatId: number };

const ChatComponent = ({ chatId }: Props) => {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState("");
  const hasAddedMessageRef = useRef(false);

  const {
    data: historyData,
    isLoading: isLoadingHistory,
    refetch,
  } = useQuery({
    queryKey: ["chat", chatId],
    queryFn: async () => {
      const res = await axios.post<Message[]>("/api/get-messages", { chatId });
      return res.data;
    },
  });

  // Load initial messages ONLY once
  useEffect(() => {
    if (historyData && historyData.length > 0 && messages.length === 0) {
      setMessages(historyData);
    }
  }, [historyData]);

  // Auto-scroll
  useEffect(() => {
    const messageContainer = document.getElementById("message-container");
    if (messageContainer) {
      messageContainer.scrollTop = messageContainer.scrollHeight;
    }
  }, [messages, streamingMessage]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!input || input.trim() === "" || isStreaming) return;

    const userMessage = input;
    setInput("");

    // Add user message to UI immediately
    const newUserMessage: Message = {
      id: `temp-user-${Date.now()}`,
      role: "user",
      content: userMessage,
    };

    setMessages((prev) => [...prev, newUserMessage]);

    // Reset flags
    setIsStreaming(true);
    setStreamingMessage("");
    hasAddedMessageRef.current = false;

    try {
      // Prepare messages for API
      const allMessages = [...messages, newUserMessage];

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: allMessages,
          chatId,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to get response from server");
      }

      // Read the stream manually
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullText = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();

          if (done) break;

          // Decode chunk and append to streaming message
          const chunk = decoder.decode(value, { stream: true });
          fullText += chunk;
          setStreamingMessage(fullText);
        }
      }

      // Only add the message once when streaming completes
      if (!hasAddedMessageRef.current && fullText) {
        hasAddedMessageRef.current = true;

        const aiMessage: Message = {
          id: `temp-ai-${Date.now()}`,
          role: "assistant",
          content: fullText,
        };

        setMessages((prev) => [...prev, aiMessage]);
      }

      // Clear streaming message after adding to array
      setStreamingMessage("");
      setIsStreaming(false);

      // Reload from database to get real IDs
      setTimeout(async () => {
        const { data } = await refetch();
        if (data) {
          setMessages(data);
        }
      }, 1000);
    } catch (error) {
      console.error("Error streaming:", error);

      // Add error message to chat
      const errorMessage: Message = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content:
          "⚠️ I ran into some problem. Please check your APIs and try again.",
      };

      setMessages((prev) => [...prev, errorMessage]);
      setStreamingMessage("");
      setIsStreaming(false);
    }
  };

  return (
    <div className="relative h-screen flex flex-col bg-gray-50">
      <div className="sticky top-0 inset-x-0 p-4 bg-white border-b z-10 shadow-sm">
        <h3 className="text-xl font-bold">Chat</h3>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4" id="message-container">
        {isLoadingHistory && (
          <div className="text-center py-4 text-gray-500">
            Loading chat history...
          </div>
        )}

        <div className="flex flex-col gap-3 pb-4">
          {/* Display all messages */}
          {messages.map((message, index) => {
            const isUser = message.role === "user";
            const isError = message.content.startsWith("⚠️");

            return (
              <div
                key={message.id || `msg-${index}`}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`rounded-lg px-4 py-2 max-w-[70%] shadow-sm ${
                    isUser
                      ? "bg-blue-600 text-white"
                      : isError
                      ? "bg-red-50 text-red-800 border border-red-300"
                      : "bg-white text-gray-900 border border-gray-200"
                  }`}
                >
                  <p className="text-sm whitespace-pre-wrap break-words">
                    {message.content}
                  </p>
                </div>
              </div>
            );
          })}

          {/* Show streaming message ONLY while actively streaming */}
          {isStreaming && streamingMessage && (
            <div className="flex justify-start">
              <div className="bg-white text-gray-900 border border-blue-300 rounded-lg px-4 py-2 max-w-[70%] shadow-sm">
                <p className="text-sm whitespace-pre-wrap break-words">
                  {streamingMessage}
                  <span className="inline-block w-1 h-4 ml-1 bg-blue-500 animate-pulse"></span>
                </p>
              </div>
            </div>
          )}

          {/* Loading indicator before stream starts */}
          {isStreaming && !streamingMessage && (
            <div className="flex justify-start">
              <div className="bg-white text-gray-900 rounded-lg px-4 py-3 border border-gray-200 shadow-sm">
                <div className="flex gap-1 items-center">
                  <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div>
                  <div
                    className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"
                    style={{ animationDelay: "0.1s" }}
                  ></div>
                  <div
                    className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"
                    style={{ animationDelay: "0.2s" }}
                  ></div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="sticky bottom-0 inset-x-0 px-4 py-4 bg-white border-t shadow-lg"
      >
        <div className="flex gap-2 max-w-4xl mx-auto">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask any question..."
            className="flex-1"
            disabled={isStreaming}
            autoComplete="off"
          />
          <Button
            type="submit"
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
            disabled={isStreaming || !input || input.trim() === ""}
          >
            <SendIcon className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </div>
  );
};

export default ChatComponent;
